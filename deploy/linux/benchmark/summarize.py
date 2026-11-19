import json, pathlib, statistics, sys, csv
root=pathlib.Path(sys.argv[1]); groups={}; rows=[]; fingerprints=set()
for file in sorted((root/'evidence').glob('r*-n*-?.json')):
    r=json.loads(file.read_text()); ack=r['metrics'].get('ack',{})
    if not r['workloadMatched'] or r['errors'] or r['timeouts'] or r['disconnects']:
        raise SystemExit('Invalid run retained for investigation: '+file.name)
    if r['serverAfter']['state']['ai']!=0 or r['serverAfter']['profilingAllowed']:
        raise SystemExit('AI/profiling conditions differ: '+file.name)
    elapsed=r['serverAfter']['elapsedMs']/1000
    tick=r['serverAfter']['measures'].get('tick.interval',{}).get('n',0)/elapsed
    rows.append(dict(run=r['id'],players=r['players'],version=r['version'],p50=ack.get('p50'),p95=ack.get('p95'),p99=ack.get('p99'),tick_hz=tick,full_states_per_player_second=r['fullFrames']/r['players']/r['measurementSeconds'],errors=len(r['errors']),disconnects=r['disconnects']))
    groups.setdefault((r['players'],r['version']),[]).append(ack.get('p95'))
for file in (root/'private').glob('r*/fixture-*.json'):
    fingerprints.add(json.loads(file.read_text())['normalizedStateHash'])
if len(fingerprints)!=1: raise SystemExit('Fixture reset fingerprints differ')
with (root/'runs.csv').open('w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
summary=[dict(players=k[0],version=k[1],runs=len(v),median_p95_ms=statistics.median(v),min_p95_ms=min(v),max_p95_ms=max(v),cv=statistics.pstdev(v)/statistics.mean(v)) for k,v in sorted(groups.items())]
(root/'summary.json').write_text(json.dumps(dict(fixture_verified=True,groups=summary),indent=2))
print(json.dumps(summary,indent=2))
