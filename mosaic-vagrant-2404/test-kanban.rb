require 'rom'
require 'rom-sql'

class Tasks < ROM::Relation[:sql]
  schema(infer: true)
end

config = ROM::Configuration.new(:sql, ENV.fetch('DB_URI'))
config.register_relation(Tasks)
container = ROM.container(config)
database = config.gateways[:default].connection

database.transaction(rollback: :always) do
  tasks = container.relations[:tasks]
  task = tasks.command(:create).call(
    name: 'Kanban transaction test', project_id: 'test', user_id: 'test',
    assigned_user_id: 'test', tag_id: '', status: 'todo',
    created_at: Time.now, updated_at: Time.now
  )
  relation = tasks.where(id: task[:id])
  relation.command(:update).call(status: 'done', updated_at: Time.now)
  raise 'Status update failed' unless relation.first[:status] == 'done'
  relation.command(:delete).call
  raise 'Task deletion failed' if relation.first
end
puts 'Kanban database transaction passed (rolled back)'
