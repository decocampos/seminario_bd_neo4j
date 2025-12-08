// database.js
const neo4j = require('neo4j-driver');

// Configurar a conexão com o Neo4j via variáveis de ambiente
const NEO4J_URI = process.env.NEO4J_URI || 'neo4j+s://4e3ad660.databases.neo4j.io';
const NEO4J_USER = process.env.NEO4J_USER || 'neo4j';
const NEO4J_PASSWORD = process.env.NEO4J_PASSWORD || 'teste';

const driver = neo4j.driver(
  NEO4J_URI,
  neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD)
);
module.exports = driver;
