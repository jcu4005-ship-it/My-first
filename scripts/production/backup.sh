#!/usr/bin/env bash
# 운영 DB 사본을 암호로 잠근 파일 하나로 만들고, 그 파일을 임시 DB에 되살려 원본과 같은지 확인한다.
#   backup.sh make <--remote | --local>   사본을 만들고 잠근다 (원본은 읽기만 한다)
#   backup.sh check                       잠근 파일을 열어 임시 DB(이 컴퓨터의 로컬 DB)에 되살리고 견준다
# 암호는 BACKUP_PASSPHRASE 환경변수로만 받는다. Actions 기록은 공개되므로 DB 오류 문구, 자료, 건수를 화면에 찍지 않는다.
set -euo pipefail
umask 077

DIR="${BACKUP_DIR:?BACKUP_DIR 가 필요합니다}"
OUT="$DIR/roundi-prod-backup.tar.gpg"
LOCAL_DB="${LOCAL_DB_CONTAINER:-supabase_db_gathering}"
VERSION_SQL="select max(version) as v from supabase_migrations.schema_migrations"
COUNTS_SQL="select string_agg(format('%s=%s', c.relname, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text), ',' order by c.relname) as v from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'"

fail() { echo "::error::$1"; exit 1; }
# 명령의 출력은 파일로만 보낸다. 실패하면 단계 이름만 알린다
quiet() { local what="$1"; shift; "$@" > "$DIR/last.log" 2>&1 || fail "$what 단계에서 실패했습니다 (자료가 섞일 수 있어 자세한 내용은 기록에 남기지 않습니다)"; }
value() { # DB에서 값 하나 읽기 (읽기 전용)
  npx supabase db query "$1" --read-only --output-format json "$2" 2> "$DIR/last.log" | node -e '
    const find = (v) => { if (Array.isArray(v)) { for (const x of v) { const r = find(x); if (r !== undefined) return r; } return undefined; }
      if (v && typeof v === "object") { if ("v" in v) return v.v; for (const x of Object.values(v)) { const r = find(x); if (r !== undefined) return r; } } return undefined; };
    let d = ""; process.stdin.on("data", (c) => (d += c)).on("end", () => { const r = find(JSON.parse(d)); if (r == null) process.exit(1); process.stdout.write(String(r)); });' 2>> "$DIR/last.log"
}
need_passphrase() { [ "${#BACKUP_PASSPHRASE}" -ge 20 ] || fail "암호(BACKUP_PASSPHRASE)는 20자 이상이어야 합니다"; }
lock() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<< "$BACKUP_PASSPHRASE"; }
# 견줄 줄만 뽑는다: 표의 자료와 일련번호. 줄 앞에 표나 일련번호 이름을 적고, 뽑을 때마다 달라지는 순서는 없앤다
rows() { awk '/^COPY /{t=$2} t {print t "\t" $0} !t && /^SELECT pg_catalog\.setval\(/ {split($0, q, "\047"); print q[2] "\t" $0} /^\\\.$/{t=""}' "$1" | LC_ALL=C sort; }
# 임시 DB에만 있는 Supabase 내부 표는 비어 있을 때만 뺀다 (운영과 판이 조금 달라 생긴다). public 표는 빼지 않는다
without_empty_extras() { awk -F'\t' 'NR == FNR {known[$1]; next} ($1 in known) || $1 ~ /^"public"\./ || !($2 ~ /^COPY / || $2 == "\\." || $2 ~ /^SELECT pg_catalog\.setval\(/)' "$1" "$2"; }
# 표와 칸의 이름만 골라 알린다 (자료 값은 빼고)
names_only() { grep -oE '(relation|schema|column|table) "[A-Za-z0-9_.]+"( of relation "[A-Za-z0-9_]+")? does not exist|permission denied for [a-z]+ [A-Za-z0-9_]+' "$1" | sort -u | head -5 | sed 's/^/  - /' || true; }

make_backup() {
  local from="$1"; case "$from" in --remote | --local) ;; *) fail "--remote 또는 --local 을 적어 주세요" ;; esac
  need_passphrase
  mkdir -p "$DIR/raw"
  value "$from" "$VERSION_SQL" > "$DIR/raw/version.txt" || fail "DB 단계 번호를 읽지 못했습니다"
  grep -qE '^[0-9]{14}$' "$DIR/raw/version.txt" || fail "DB 단계 번호가 이상합니다"
  local target=(); [ "$from" = "--remote" ] && target=(--remote)
  quiet "구조 복사" npx supabase db dump "${target[@]}" -f "$DIR/raw/schema.sql"
  quiet "자료 복사" npx supabase db dump "${target[@]}" --data-only --use-copy -f "$DIR/raw/data.sql"
  value "$from" "$COUNTS_SQL" > "$DIR/raw/counts.txt" || fail "표마다 몇 건인지 읽지 못했습니다"
  grep -q '^COPY "auth"."users"' "$DIR/raw/data.sql" && grep -q '^COPY "public"."profiles"' "$DIR/raw/data.sql" && tail -3 "$DIR/raw/data.sql" | grep -q 'RESET ALL' || fail "사본이 끝까지 만들어지지 않았습니다"
  (cd "$DIR/raw" && sha256sum version.txt schema.sql data.sql counts.txt > SHA256SUMS)
  tar -C "$DIR" -cf "$DIR/plain.tar" raw
  lock --symmetric --cipher-algo AES256 --s2k-mode 3 --s2k-digest-algo SHA512 --s2k-count 65011712 -o "$OUT" "$DIR/plain.tar" > "$DIR/last.log" 2>&1 || fail "파일을 잠그지 못했습니다"
  rm -rf "$DIR/raw" "$DIR/plain.tar"
  echo "사본을 만들고 잠갔습니다"
}

check_backup() {
  need_passphrase
  local open="$DIR/open"; rm -rf "$open"; mkdir -p "$open"
  lock --decrypt -o "$open/plain.tar" "$OUT" > "$DIR/last.log" 2>&1 || fail "잠근 파일을 열지 못했습니다"
  tar -C "$open" -xf "$open/plain.tar"; local cd_raw="$open/raw"
  (cd "$cd_raw" && sha256sum --quiet -c SHA256SUMS) > "$DIR/last.log" 2>&1 || fail "파일 내용이 만들 때와 다릅니다"
  echo "1/3 잠근 파일이 암호로 열립니다"

  # 사본을 뜬 때와 같은 단계의 빈 DB를 만들고 자료를 넣는다. 한 줄이라도 들어가지 않으면 실패한다
  quiet "임시 DB 준비" npx supabase db reset --local --no-seed --version "$(cat "$cd_raw/version.txt")"
  { echo "begin;"; echo "set session_replication_role = replica;"
    grep -E '^COPY ' "$cd_raw/data.sql" | sed -E 's/^COPY ("[^"]+"\."[^"]+").*/truncate \1 cascade;/' | sort -u
    cat "$cd_raw/data.sql"; echo "commit;"; } > "$open/restore.sql"
  docker exec -i "$LOCAL_DB" psql -q -v ON_ERROR_STOP=1 -U supabase_admin -d postgres < "$open/restore.sql" > "$DIR/last.log" 2>&1 || { names_only "$DIR/last.log"; fail "자료를 되살리지 못했습니다"; }
  echo "2/3 임시 DB에 되살렸습니다"

  quiet "되살린 자료 읽기" npx supabase db dump --data-only --use-copy -f "$open/again.sql"
  rows "$cd_raw/data.sql" > "$open/a.txt"; rows "$open/again.sql" > "$open/all.txt"; without_empty_extras "$open/a.txt" "$open/all.txt" > "$open/b.txt"
  [ -s "$open/a.txt" ] || fail "견줄 자료가 없습니다"
  if ! cmp -s "$open/a.txt" "$open/b.txt"; then
    LC_ALL=C comm -3 "$open/a.txt" "$open/b.txt" | sed 's/^\t//' | cut -f1 | sort | uniq -c | head -10 | awk '{print "  - 다른 표: " $2}'
    fail "되살린 자료가 사본과 다릅니다"
  fi
  value --local "$COUNTS_SQL" > "$open/counts.txt" || fail "되살린 DB의 건수를 읽지 못했습니다"
  if ! cmp -s "$open/counts.txt" "$cd_raw/counts.txt"; then
    comm -3 <(tr ',' '\n' < "$cd_raw/counts.txt" | LC_ALL=C sort) <(tr ',' '\n' < "$open/counts.txt" | LC_ALL=C sort) | tr -d '\t' | cut -d= -f1 | sort -u | head -10 | sed 's/^/  - 건수가 다른 표: /'
    fail "표마다 건수가 원본과 다릅니다. 그사이 자료가 바뀌었을 수 있으니 한 번 더 실행해 주세요"
  fi
  echo "3/3 되살린 자료가 원본과 같습니다 (모든 표의 건수와 내용)"
  rm -rf "$open"
}

case "${1:-}" in
  make) make_backup "${2:-}" ;;
  check) check_backup ;;
  *) fail "make 또는 check 를 적어 주세요" ;;
esac
