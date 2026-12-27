#!/usr/bin/env bash
set -euo pipefail
source=/mnt/mosaic-source
target=/opt/mosaic
cd "$target"
stamp=$(date +%Y%m%d-%H%M%S)
docker compose exec -T postgresql pg_dump -U postgres -Fc microservice-task > "/home/vagrant/mosaic-tasks-$stamp.dump"
docker compose exec -T mysql sh -c 'exec mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" microservice-project' > "/home/vagrant/mosaic-projects-$stamp.sql"
test -s "/home/vagrant/mosaic-tasks-$stamp.dump"
test -s "/home/vagrant/mosaic-projects-$stamp.sql"
echo "Sauvegardes : $stamp"
cp "$source/protos/project/"*.go "$source/protos/project/project.proto" "$target/protos/project/"
cp "$source/protos/task/"*.go "$source/protos/task/task.proto" "$target/protos/task/"
cp "$source/projectService/api.py" "$target/projectService/api.py"
cp "$source/projectService/proto/project_pb2.py" "$source/projectService/proto/project_pb2_grpc.py" "$target/projectService/proto/"
cp "$source/taskService/api/task_api.rb" "$target/taskService/api/task_api.rb"
cp "$source/taskService/proto/task/task_pb.rb" "$source/taskService/proto/task/task_services_pb.rb" "$target/taskService/proto/task/"
docker compose build project task
docker compose up -d --no-deps --no-build project task
bash <(tr -d '\r' < /vagrant/deploy-tags.sh)
