#!/usr/bin/env bash
set -Eeuo pipefail
[[ "$EUID" = 0 ]] || { echo 'Run with sudo'; exit 1; }
source /etc/os-release
[[ "$ID" = ubuntu && "$(dpkg --print-architecture)" = amd64 ]] || { echo 'Ubuntu amd64 required'; exit 1; }
user="${1:-pvpdeploy}"
[[ "$user" =~ ^[a-z][a-z0-9_-]*$ ]] || exit 1
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git openssh-server ufw age jq python3 sysstat smartmontools ntfs-3g openssl util-linux procps
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
 for conflicting in docker.io docker-compose docker-compose-v2 podman-docker containerd runc; do
  if dpkg-query -W -f='${Status}' "$conflicting" 2>/dev/null | grep -q 'install ok installed'; then echo "Review existing conflicting package $conflicting; no automatic removal" >&2; exit 1; fi
 done
 install -m 0755 -d /etc/apt/keyrings
 curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
 chmod a+r /etc/apt/keyrings/docker.asc
 cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
 apt-get update
 apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
id "$user" >/dev/null 2>&1 || adduser --disabled-password --gecos '' "$user"
usermod -aG docker "$user"
install -d -m 700 -o "$user" -g "$user" /srv/pvpworld
for dir in config state releases staging shared control; do install -d -m 700 -o "$user" -g "$user" "/srv/pvpworld/$dir"; done
install -d -m 755 -o "$user" -g "$user" /srv/pvpworld/config/repairs
install -d -m 700 -o "$user" -g "$user" "/home/$user/.ssh"
systemctl enable --now docker ssh
timedatectl set-ntp true
echo 'Docker/SSH/time sync configured. Re-login for Docker group membership (root-equivalent privilege).'
echo 'No disks, HDD mounts, SSH authentication policies, tunnel, or firewall rules were changed.'
echo 'Next: install your public SSH key, test a SECOND session, then restrict SSH to the LAN and disable passwords.'
ufw status verbose
