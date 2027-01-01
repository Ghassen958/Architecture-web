# frozen_string_literal: true

ROM::SQL.migration do
  change do
    alter_table :tasks do
      add_column :status, String, null: false, default: 'todo'
    end
  end
end
