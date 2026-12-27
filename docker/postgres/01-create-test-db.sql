SELECT 'CREATE DATABASE moneta_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'moneta_test')\gexec
