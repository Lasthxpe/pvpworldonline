#!/usr/bin/env bash
source "$(dirname "$0")/common.sh"
date -u
dc ps
echo 'Resource usage (point-in-time):'
ids="$(dc ps -q)"; [[ -z "$ids" ]] || docker stats --no-stream $ids
df -h / /var/lib/docker "${BACKUP_MOUNT:-/}"
free -h
uptime
for id in $(dc ps -q); do docker inspect "$id" --format '{{.Name}} restart={{.RestartCount}} oom={{.State.OOMKilled}} health={{if .State.Health}}{{.State.Health.Status}}{{else}}n/a{{end}}'; done
dc exec -T db pg_isready -U mapwars -d mapwars
dc exec -T game node -e 'const r=await fetch("http://127.0.0.1:8770/api/metrics",{headers:{Authorization:"Bearer "+process.env.METRICS_TOKEN}});if(!r.ok)throw Error("Protected metrics unavailable");console.log(JSON.stringify(await r.json(),null,2))'
echo 'Metrics are a current snapshot: tickMs is work duration, NOT effective tick frequency.'
echo 'For interval rates and command p50/p95/p99 run the isolated benchmark, not live synthetic commands.'
echo 'Private recent errors (review locally; redact before sharing):'
dc logs --since 10m --tail 40 game db
