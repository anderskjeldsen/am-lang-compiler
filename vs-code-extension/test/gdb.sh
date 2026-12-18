#!/bin/sh
set -eu
if ! command -v gdb >/dev/null 2>&1; then
    echo 'SKIP: GDB is unavailable'
    exit 0
fi
headers=${1:?"Usage: $0 <V1 -debug build directory, containing shared/ and additional/am-lang-core/>"}
extension=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PYTHONDONTWRITEBYTECODE=1 LC_ALL=C.UTF-8
"${CC:-cc}" -g -O0 -no-pie -DFEATURE_FLOATING_POINT \
    -I "$headers/shared" -I "$headers/additional/am-lang-core" "$extension/test/values.c" -o "$tmp/values"
gdb -nx -batch -iex 'set debuginfod enabled off' "$tmp/values" \
    -ex "source $extension/debug/amlang_gdb.py" \
    -ex 'print &word_object' -ex 'print &boxed_int' -ex 'print &boxed_long' \
    -ex 'print &boxed_bool' -ex 'print &boxed_double' -ex 'print optional' -ex 'print missing' \
    -ex 'print wrapped' -ex 'print tagged' -ex 'print &large_array' -ex 'print &strings_array' \
    -ex 'print &any_array' -ex 'print &list_object' -ex 'print &error_object' >"$tmp/output" 2>&1
cat "$tmp/output"
for expected in \
    '"hé\u0000llo"' '= -42' '= 9000000000' '= true' '= 4.25' '= -7' '= null' '= 3' \
    'Array<Am.Lang.Int>(20) [42, -9, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, …]' \
    'Array<Am.Lang.String>(2) ["hé\u0000llo", null]' \
    'Array<Am.Lang.Any>(3) [-9, null, "hé\u0000llo"]' \
    'List<Am.Lang.Int>(2) [42, -9]' 'Demo.Error: "hé\u0000llo"'
do
    if ! grep -F -- "$expected" "$tmp/output" >/dev/null; then
        printf 'Missing GDB output: %s\n' "$expected" >&2
        exit 1
    fi
done
line=$(awk '/break here/ { print NR }' "$extension/test/values.c")
if gdb -nx -batch -iex 'set debuginfod enabled off' "$tmp/values" \
    -ex 'set disable-randomization off' -ex "source $extension/debug/amlang_gdb.py" \
    -ex "break values.c:$line" -ex run -ex amlang-locals >"$tmp/live" 2>&1; then
    grep -Fx 'total = -7' "$tmp/live"
    grep -Fx 'names = List<Am.Lang.Int>(2) [42, -9]' "$tmp/live"
    if grep -E '^(__var|__res|__fun_ptr|__direct_res|prop___|__returning)' "$tmp/live"; then exit 1; fi
elif grep -F 'ptrace: Operation not permitted' "$tmp/live"; then
    echo 'SKIP: live locals require ptrace'
else
    cat "$tmp/live" >&2
    exit 1
fi
