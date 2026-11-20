#!/usr/bin/env bash
# No Docker socket or real server. Fake host 1001 / image 1000; native DAC is
# covered separately by permissions.test.sh on Ubuntu with the actual image.
set -Eeuo pipefail
scripts="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
[[ "$tmp" = "${TMPDIR:-/tmp}/tmp."* && "$tmp" != / ]] || exit 1
if [[ "$(uname -s)" = MINGW* || "$(uname -s)" = MSYS* ]]; then win_tmp="$(cygpath -m "$tmp")"; drive="${win_tmp:0:1}"; tmp="/${drive,,}/${win_tmp:3}"; fi
# Keep this test's evidence; do not delete existing study directories.
echo "Fixture evidence: $tmp"
mkdir "$tmp/bin" "$tmp/runtime"
real_python="$(command -v python3)"
real_cat="$(command -v cat)"
cat > "$tmp/bin/python3" <<SH
#!/bin/bash
exec '$real_python' '$scripts/fixture-python.py' "\$@"
SH
cat > "$tmp/bin/docker" <<SH
#!/bin/bash
exec python3 '$scripts/fixture.py' "\$@"
SH
cat > "$tmp/bin/id" <<'SH'
#!/bin/bash
echo 1001
SH
cat > "$tmp/bin/stat" <<'SH'
#!/bin/bash
[[ "$2" = %u ]] && echo 1001 || echo 600
SH
cat > "$tmp/bin/flock" <<'SH'
#!/bin/bash
exit 0
SH
cat > "$tmp/bin/curl" <<'SH'
#!/bin/bash
exit 0
SH
cat > "$tmp/bin/free" <<'SH'
#!/bin/bash
echo 'Synthetic host memory'
SH
cat > "$tmp/bin/cat" <<SH
#!/bin/bash
if [[ "\$1" = /proc/* ]]; then echo 'synthetic host snapshot'; else exec '$real_cat' "\$@"; fi
SH
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH" TMPDIR="$tmp/runtime"
a="sha256:$(printf 'a%.0s' {1..64})"; b="sha256:$(printf 'b%.0s' {1..64})"
for testcase in matched capacity paired fingerprint-fail driver-fail foreign-cleanup; do
 mkdir "$tmp/$testcase"
 export BENCH_FIXTURE="$tmp/$testcase" TEST_CASE="$testcase" BENCH_OUTPUT="$tmp/$testcase/output"
 if [[ "$(uname -s)" = MINGW* || "$(uname -s)" = MSYS* ]]; then export BENCH_FIXTURE="$(cygpath -m "$BENCH_FIXTURE")"; fi
 mode=controlled; repeats=2; sizes='25 100'; second="$b"
 [[ "$testcase" != capacity ]] || { mode=capacity; repeats=1; sizes=25; second="$a"; }
 export BENCH_DIAGNOSTICS=off
 [[ "$testcase" != paired ]] || { mode=capacity; repeats=2; sizes=30; second="$a"; export BENCH_DIAGNOSTICS=paired; }
 code=0
 bash "$scripts/run.sh" "$mode" "$sizes" "$repeats" "$a" "$second" > "$tmp/$testcase/log" 2>&1 || code=$?
 if [[ "$testcase" = matched || "$testcase" = capacity || "$testcase" = paired ]]; then
  [[ "$code" = 0 ]] || { cat "$tmp/$testcase/log"; exit 1; }
 else [[ "$code" != 0 ]] || { echo "Failure case unexpectedly succeeded: $testcase"; exit 1; }; fi
 python3 - "$tmp/$testcase" "$testcase" <<'PY'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]);case=sys.argv[2];s=json.loads((p/'state.json').read_text())
if case=='foreign-cleanup':
 assert list(s['containers'])==['pvp-bench-tool'] and s['network'], 'Foreign resources were removed'
else:assert not s['containers'] and not s['network'], 'Owned resources leaked'
if case=='matched':
 a='sha256:'+'a'*64;b='sha256:'+'b'*64
 assert s['appOrder']==[a,b,a,b,b,a,b,a], 'A/B order changed'
 assert (p/'output/summary.json').exists()
if case=='capacity':assert len(s['appOrder'])==1
if case=='paired':
 runs=[json.loads(f.read_text()) for f in sorted((p/'output/evidence').glob('r*-n*-?.json'))]
 assert len(runs)==4 and sum(r['diagnosticEnabled'] for r in runs)==2
 assert all(r['diagnosticEnabled']==(r['version']=='b') for r in runs)
 assert len(set(s['appOrder']))==1
 assert json.loads((p/'output/diagnostic-report.json').read_text())['pairedOverhead'][0]['verdict']=='NEED_5_REPEATS'
 app=[json.loads(l) for l in (p/'commands.jsonl').read_text().splitlines() if 'pvp-bench-app' in json.loads(l) and json.loads(l)[0]=='run']
 assert [next(x for x in c if x.startswith('BENCH_DIAGNOSTICS=')) for c in app]==['BENCH_DIAGNOSTICS=0','BENCH_DIAGNOSTICS=1','BENCH_DIAGNOSTICS=1','BENCH_DIAGNOSTICS=0']
if case=='driver-fail':assert list((p/'output/evidence').glob('failure-*.json')), 'Failure evidence lost'
commands=[json.loads(l) for l in (p/'commands.jsonl').read_text().splitlines()]
for c in commands:
 if c[0]=='run':assert '--user' not in c
 if c[0]=='exec':assert c[1:3]==['--user','postgres']
assert not any(c[0]=='cp' for c in commands)
PY
 echo "PASS $testcase (simulated Docker/DAC)"
done
echo 'Benchmark CLI fixtures passed: 6'
