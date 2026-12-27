#!/usr/bin/env bash
set -euo pipefail
source=/mnt/mosaic-source
target=/opt/mosaic
cd "$target"
backup="/home/vagrant/mosaic-tasks-$(date +%Y%m%d-%H%M%S).dump"
docker compose exec -T postgresql pg_dump -U postgres -Fc microservice-task > "$backup"
test -s "$backup"
echo "Sauvegarde PostgreSQL : $backup"
cp "$source/protos/task/task.proto" "$source/protos/task/task.pb.go" "$target/protos/task/"
cp "$source/taskService/proto/task/task_pb.rb" "$target/taskService/proto/task/task_pb.rb"
cp "$source/taskService/api/task_api.rb" "$target/taskService/api/task_api.rb"
cp "$source/taskService/db/migrate/20261227000100_add_task_status.rb" "$target/taskService/db/migrate/"
docker compose build task
docker compose up -d --no-deps --no-build task
ready=0
for attempt in $(seq 1 60); do
  if docker compose exec -T postgresql psql -U postgres -d microservice-task -tAc \
    "SELECT 1 FROM information_schema.columns WHERE table_name='tasks' AND column_name='status'" | grep -q 1 &&
    [ -n "$(docker compose ps -q task)" ]; then
    ready=1
    break
  fi
  sleep 3
done
if [ "$ready" -ne 1 ]; then
  docker compose logs --tail=40 task
  exit 1
fi
tr -d '\r' < /vagrant/deploy-tags.sh > /tmp/mosaic-deploy-tags.sh
bash /tmp/mosaic-deploy-tags.sh
