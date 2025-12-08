// routes/userRoutes.js
const express = require('express');
const router = express.Router();
const neo4j = require('neo4j-driver');
const driver = require('../database'); // Importa a conexão com Neo4j

// 📌 Criar múltiplos usuários (POST /users)
router.post('/', async (req, res) => {
    // Se o body não for um array, converte-o em array
    const input = Array.isArray(req.body) ? req.body : [req.body];
    const session = driver.session();

    try {
      const results = [];

      for (const user of input) {
        // Desestruturação dos atributos do usuário
        const { name, age, email, city, interests, createdAt } = user;
        const payload = { name, age, email, city, interests, createdAt };
        const props = {};
        for (const [k, v] of Object.entries(payload)) {
          if (v !== undefined) props[k] = v;
        }
        if (props.createdAt === undefined) props.createdAt = new Date().toISOString();
        if (props.interests !== undefined && !Array.isArray(props.interests)) {
          props.interests = [String(props.interests)];
        }

        const result = await session.run(
          `CREATE (u:User)
           SET u += $props
           RETURN u`,
          { props }
        );
        // Armazena as propriedades do nó criado
        results.push(result.records[0].get('u').properties);
      }

      // Se o input original era um único objeto, retorna singular
      if (!Array.isArray(req.body)) {
        return res.status(201).json({ user: results[0] });
      }

      // Caso contrário, retorna um array de usuários
      res.status(201).json({ users: results });

    } catch (error) {
      res.status(500).json({ error: error.message });
    } finally {
      await session.close();
    }
});

  
// 📌 Listar todos os usuários (GET /users)
router.get('/', async (req, res) => {
  const session = driver.session();
  try {
    const result = await session.run(`MATCH (u:User) RETURN u`);
    const users = result.records.map(record => {
      const userNode = record.get('u');
      const user = userNode.properties;
      user.id = userNode.identity.toInt(); // Converte ID interno do Neo4j
      return user;
    });
    res.json({ users });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Buscar usuários com interesses ou cidade em comum (GET /common/:tipo/:valor)
router.get('/common/:tipo/:valor', async (req, res) => {
  const { tipo, valor } = req.params;
  const session = driver.session();

  let query = "";
  let params = {};

  if (tipo === "city") {
    query = `MATCH (u:User) WHERE u.city = $valor RETURN u`;
    params.valor = valor;
  } else if (tipo === "interest") {
    query = `MATCH (u:User) WHERE $valor IN u.interests RETURN u`;
    params.valor = valor;
  } else {
    return res.status(400).json({ error: "Tipo de busca inválido. Use 'city' ou 'interest'." });
  }

  try {
    const result = await session.run(query, params);
    const users = result.records.map(record => {
      const userNode = record.get('u');
      const user = userNode.properties;
      user.id = userNode.identity.toInt();
      return user;
    });

    res.json({ users });

  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// Deletar um usuário pelo id (DELETE /users/:id)
router.delete('/:id', async (req, res) => {
    // Extraímos o id dos parâmetros da URL.
    const { id } = req.params;
    const session = driver.session();
  
    try {
      // Executa a query para encontrar o nó do usuário com base no id interno do Neo4j
      // e o deleta. A função id(u) retorna o id interno do nó.
      const result = await session.run(
        `MATCH (u:User)
         WHERE id(u) = toInteger($id)
         DELETE u
         RETURN COUNT(u) as deletedCount`,
        { id }
      );
  
      // O resultado retorna o número de nós deletados.
      const deletedCount = result.records[0].get('deletedCount').toNumber();
      
      // Se nenhum usuário foi deletado, significa que o id não foi encontrado.
      if (deletedCount === 0) {
        return res.status(404).json({ error: "Usuário não encontrado" });
      }
  
      res.json({ message: "Usuário deletado com sucesso", deletedCount });
    } catch (error) {
      res.status(500).json({ error: error.message });
    } finally {
      await session.close();
    }
  });
  
// Buscar usuários por cidade, faixa de idade e interesse (GET /search)
router.get('/search', async (req, res) => {
  const { city, minAge, maxAge, interest } = req.query;

  // Validação dos parâmetros
  if (!city || !minAge || !maxAge || !interest) {
    return res.status(400).json({ 
      error: "Parâmetros 'city', 'minAge', 'maxAge' e 'interest' são obrigatórios." 
    });
  }

  const session = driver.session();

  try {
    // Query que busca usuários com base nos filtros
    const query = `
      MATCH (u:User)
      WHERE u.city = $city 
        AND u.age >= toInteger($minAge) 
        AND u.age <= toInteger($maxAge)
        AND $interest IN u.interests
      RETURN u
    `;
    const params = { city, minAge, maxAge, interest };
    const result = await session.run(query, params);

    const users = result.records.map(record => {
      const userNode = record.get('u');
      const user = userNode.properties;
      user.id = userNode.identity.toInt(); // Converte o ID interno do Neo4j para número
      return user;
    });

    res.json({ users });

  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// Atualizar parâmetros do usuário (PUT /users/:id)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const updates = req.body; // Contém os campos a serem atualizados
  const session = driver.session();

  // Construir dinamicamente a cláusula SET com base nos campos enviados
  let setClause = [];
  let params = { id };

  for (const key in updates) {
    // Ex: u.name = $name
    setClause.push(`u.${key} = $${key}`);
    params[key] = updates[key];
  }

  // Se não houver campos para atualizar, retorne erro
  if (setClause.length === 0) {
    return res.status(400).json({ error: "Nenhum campo para atualizar fornecido." });
  }

  const query = `
    MATCH (u:User)
    WHERE id(u) = toInteger($id)
    SET ${setClause.join(', ')}
    RETURN u
  `;

  try {
    const result = await session.run(query, params);

    // Se não encontrar o usuário, retorne erro 404
    if (result.records.length === 0) {
      return res.status(404).json({ error: "Usuário não encontrado." });
    }

    const userNode = result.records[0].get('u');
    const user = userNode.properties;
    user.id = userNode.identity.toInt(); // Converte o ID interno para número

    res.json({ user });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});


module.exports = router;
