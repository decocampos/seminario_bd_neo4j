// database.js
const neo4j = require('neo4j-driver');

// Configurar a conexão com o Neo4j
const driver = neo4j.driver(
  'bolt://localhost:7687', // Endereço do Neo4j
  neo4j.auth.basic('neo4j', 'SenhaNeo'),
  { encrypted: "ENCRYPTION_OFF" } 
);
module.exports = driver;
