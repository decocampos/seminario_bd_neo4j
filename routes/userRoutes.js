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

// 📌 Seguidores em comum (GET /users/:id/common-followers/:otherId)
router.get('/:id/common-followers/:otherId', async (req, res) => {
  const { id, otherId } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (u1:User), (u2:User)
       WHERE id(u1) = toInteger($id) AND id(u2) = toInteger($otherId)
       MATCH (x:User)-[:FOLLOW]->(u1)
       MATCH (x)-[:FOLLOW]->(u2)
       RETURN DISTINCT x ORDER BY x.name`,
      { id, otherId }
    );

    const common = result.records.map(rec => {
      const x = rec.get('x');
      return { id: x.identity.toInt(), ...x.properties };
    });

    res.json({ commonFollowers: common });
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


// 📌 Seguir um usuário (POST /users/:id/follow/:targetId)
router.post('/:id/follow/:targetId', async (req, res) => {
  const { id, targetId } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (a:User), (b:User)
       WHERE id(a) = toInteger($id) AND id(b) = toInteger($targetId)
       MERGE (a)-[r:FOLLOW]->(b)
       ON CREATE SET r.since = datetime(), r.type = 'FOLLOW'
       RETURN a, b, r`,
      { id, targetId }
    );

    if (result.records.length === 0) {
      return res.status(404).json({ error: 'Usuário(s) não encontrado(s).' });
    }

    const a = result.records[0].get('a');
    const b = result.records[0].get('b');
    const r = result.records[0].get('r');

    res.status(201).json({
      from: { id: a.identity.toInt(), ...a.properties },
      to: { id: b.identity.toInt(), ...b.properties },
      relationship: r.properties
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Deixar de seguir (DELETE /users/:id/follow/:targetId)
router.delete('/:id/follow/:targetId', async (req, res) => {
  const { id, targetId } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (a:User)-[r:FOLLOW]->(b:User)
       WHERE id(a) = toInteger($id) AND id(b) = toInteger($targetId)
       DELETE r
       RETURN COUNT(r) AS removed`,
      { id, targetId }
    );

    const removed = result.records[0].get('removed').toNumber();
    if (removed === 0) {
      return res.status(404).json({ error: 'Relacionamento FOLLOW não encontrado.' });
    }

    res.json({ message: 'Unfollow realizado com sucesso', removed });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Quem o usuário segue (GET /users/:id/following)
router.get('/:id/following', async (req, res) => {
  const { id } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (a:User)-[r:FOLLOW]->(b:User)
       WHERE id(a) = toInteger($id)
       RETURN b, r ORDER BY b.name`,
      { id }
    );

    const following = result.records.map(rec => {
      const b = rec.get('b');
      return { id: b.identity.toInt(), ...b.properties };
    });

    res.json({ following });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Quem segue o usuário (GET /users/:id/followers)
router.get('/:id/followers', async (req, res) => {
  const { id } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (a:User)<-[r:FOLLOW]-(b:User)
       WHERE id(a) = toInteger($id)
       RETURN b, r ORDER BY b.name`,
      { id }
    );

    const followers = result.records.map(rec => {
      const b = rec.get('b');
      return { id: b.identity.toInt(), ...b.properties };
    });

    res.json({ followers });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Seguidos em comum (GET /users/:id/common-following/:otherId)
router.get('/:id/common-following/:otherId', async (req, res) => {
  const { id, otherId } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (u1:User), (u2:User)
       WHERE id(u1) = toInteger($id) AND id(u2) = toInteger($otherId)
       MATCH (u1)-[:FOLLOW]->(x:User)
       MATCH (u2)-[:FOLLOW]->(x)
       RETURN DISTINCT x ORDER BY x.name`,
      { id, otherId }
    );

    const common = result.records.map(rec => {
      const x = rec.get('x');
      return { id: x.identity.toInt(), ...x.properties };
    });

    res.json({ commonFollowing: common });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Seguir vários usuários de uma vez (POST /users/follow/bulk)
// Body pode ser um objeto { userId, targets: [ids] } ou array desses objetos
router.post('/follow/bulk', async (req, res) => {
  const input = Array.isArray(req.body) ? req.body : [req.body];
  const session = driver.session();

  // Validação simples
  for (const item of input) {
    if (!item || item.userId === undefined || !Array.isArray(item.targets)) {
      return res.status(400).json({ error: "Formato inválido. Use { userId, targets: [ids] }" });
    }
  }

  try {
    const result = await session.run(
      `UNWIND $payload AS row
       MATCH (a:User) WHERE id(a) = toInteger(row.userId)
       UNWIND row.targets AS tid
       MATCH (b:User) WHERE id(b) = toInteger(tid)
       MERGE (a)-[r:FOLLOW]->(b)
       ON CREATE SET r.since = datetime(), r.type = 'FOLLOW'
       RETURN DISTINCT id(a) AS fromId, collect(DISTINCT id(b)) AS toIds`,
      { payload: input }
    );

    // Pode haver múltiplas linhas (um por userId)
    const summary = result.records.map(rec => ({
      fromId: rec.get('fromId').toNumber ? rec.get('fromId').toNumber() : rec.get('fromId'),
      toIds: rec.get('toIds').map(v => (v.toNumber ? v.toNumber() : v))
    }));

    res.status(201).json({ created: summary });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Criar um post (tipo Twitter, até 250 chars) (POST /users/:id/posts)
router.post('/:id/posts', async (req, res) => {
  const { id } = req.params;
  const { content } = req.body || {};
  if (typeof content !== 'string' || content.trim().length === 0) {
    return res.status(400).json({ error: 'Conteúdo do post é obrigatório.' });
  }
  if (content.length > 250) {
    return res.status(400).json({ error: 'Conteúdo deve ter no máximo 250 caracteres.' });
  }

  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (u:User) WHERE id(u) = toInteger($id)
       CREATE (p:Post { content: $content, createdAt: datetime() })
       MERGE (u)-[:POSTED { since: datetime() }]->(p)
       RETURN u, p`,
      { id, content }
    );

    if (result.records.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    const p = result.records[0].get('p');
    const u = result.records[0].get('u');
    res.status(201).json({
      user: { id: u.identity.toInt(), ...u.properties },
      post: { id: p.identity.toInt(), ...p.properties }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Criar vários posts para um usuário (POST /users/:id/posts/bulk)
// Body: array de objetos { content }
router.post('/:id/posts/bulk', async (req, res) => {
  const { id } = req.params;
  const posts = Array.isArray(req.body) ? req.body : req.body?.posts;
  if (!Array.isArray(posts) || posts.length === 0) {
    return res.status(400).json({ error: 'Envie um array de posts em req.body ou { posts: [...] }.' });
  }

  for (const p of posts) {
    if (typeof p?.content !== 'string' || p.content.trim().length === 0) {
      return res.status(400).json({ error: 'Cada post deve ter campo content não vazio.' });
    }
    if (p.content.length > 250) {
      return res.status(400).json({ error: 'Cada conteúdo deve ter no máximo 250 caracteres.' });
    }
  }

  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (u:User) WHERE id(u) = toInteger($id)
       WITH u, $posts AS posts
       UNWIND posts AS row
       CREATE (p:Post { content: row.content, createdAt: datetime() })
       MERGE (u)-[:POSTED { since: datetime() }]->(p)
       RETURN id(p) AS postId, p.content AS content`,
      { id, posts }
    );

    if (result.records.length === 0) {
      return res.status(404).json({ error: 'Usuário não encontrado.' });
    }

    const created = result.records.map(r => ({
      id: r.get('postId').toNumber ? r.get('postId').toNumber() : r.get('postId'),
      content: r.get('content')
    }));
    res.status(201).json({ posts: created });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Comentar em um post (POST /posts/:postId/comments)
// Body: { userId, text }
router.post('/posts/:postId/comments', async (req, res) => {
  const { postId } = req.params;
  const { userId, text } = req.body || {};

  if (userId === undefined) {
    return res.status(400).json({ error: 'userId é obrigatório.' });
  }
  if (typeof text !== 'string' || text.trim().length === 0) {
    return res.status(400).json({ error: 'Texto do comentário é obrigatório.' });
  }

  const session = driver.session();
  try {
    const result = await session.run(
      `MATCH (u:User) WHERE id(u) = toInteger($userId)
       MATCH (p:Post) WHERE id(p) = toInteger($postId)
       CREATE (u)-[r:COMMENTED { text: $text, createdAt: datetime() }]->(p)
       RETURN u, p, r`,
      { userId, postId, text }
    );

    if (result.records.length === 0) {
      return res.status(404).json({ error: 'Usuário ou Post não encontrado.' });
    }

    const u = result.records[0].get('u');
    const p = result.records[0].get('p');
    const r = result.records[0].get('r');
    res.status(201).json({
      user: { id: u.identity.toInt(), ...u.properties },
      post: { id: p.identity.toInt(), ...p.properties },
      comment: r.properties
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Criar vários comentários em vários posts (POST /comments/bulk)
// Body: array de { postId, userId, text }
router.post('/comments/bulk', async (req, res) => {
  const items = Array.isArray(req.body) ? req.body : req.body?.items;
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Envie um array de comentários em req.body ou { items: [...] }.' });
  }

  for (const c of items) {
    if (c?.postId === undefined || c?.userId === undefined) {
      return res.status(400).json({ error: 'Cada item deve conter postId e userId.' });
    }
    if (typeof c?.text !== 'string' || c.text.trim().length === 0) {
      return res.status(400).json({ error: 'Cada item deve conter text não vazio.' });
    }
  }

  const session = driver.session();
  try {
    const result = await session.run(
      `UNWIND $items AS row
       MATCH (u:User) WHERE id(u) = toInteger(row.userId)
       MATCH (p:Post) WHERE id(p) = toInteger(row.postId)
       CREATE (u)-[:COMMENTED { text: row.text, createdAt: datetime() }]->(p)
       RETURN id(u) AS userId, id(p) AS postId`,
      { items }
    );

    const created = result.records.map(r => ({
      userId: r.get('userId').toNumber ? r.get('userId').toNumber() : r.get('userId'),
      postId: r.get('postId').toNumber ? r.get('postId').toNumber() : r.get('postId')
    }));
    res.status(201).json({ comments: created });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Listar posts de um usuário com comentários (GET /users/:id/posts)
router.get('/:id/posts', async (req, res) => {
  const { id } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (u:User) WHERE id(u) = toInteger($id)
       MATCH (u)-[:POSTED]->(p:Post)
       OPTIONAL MATCH (c:User)-[cm:COMMENTED]->(p)
       WITH p, u AS author,
            collect(CASE WHEN cm IS NULL THEN NULL ELSE { user: c, text: cm.text, createdAt: cm.createdAt } END) AS rawComments
       WITH p, author, [rc IN rawComments WHERE rc IS NOT NULL] AS comments
       RETURN p AS post, author, comments
       ORDER BY post.createdAt DESC`,
      { id }
    );

    const posts = result.records.map(r => {
      const p = r.get('post');
      const a = r.get('author');
      const comments = r.get('comments').map(item => ({
        user: { id: item.user.identity.toInt(), ...item.user.properties },
        text: item.text,
        createdAt: item.createdAt
      }));
      return {
        post: { id: p.identity.toInt(), ...p.properties },
        author: { id: a.identity.toInt(), ...a.properties },
        comments
      };
    });

    res.json({ posts });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Feed: posts do próprio usuário e de quem ele segue (GET /users/:id/feed)
router.get('/:id/feed', async (req, res) => {
  const { id } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (me:User) WHERE id(me) = toInteger($id)
       MATCH (a:User)-[:POSTED]->(p:Post)
       WHERE id(a) = toInteger($id) OR (me)-[:FOLLOW]->(a)
       OPTIONAL MATCH (c:User)-[cm:COMMENTED]->(p)
       WITH p, a AS author,
            collect(CASE WHEN cm IS NULL THEN NULL ELSE { user: c, text: cm.text, createdAt: cm.createdAt } END) AS rawComments
       WITH p, author, [rc IN rawComments WHERE rc IS NOT NULL] AS comments
        RETURN p AS post, author, comments
        ORDER BY post.createdAt DESC`,
      { id }
    );

    const items = result.records.map(r => {
      const p = r.get('post');
      const a = r.get('author');
      const comments = r.get('comments').map(item => ({
        user: { id: item.user.identity.toInt(), ...item.user.properties },
        text: item.text,
        createdAt: item.createdAt
      }));
      return {
        post: { id: p.identity.toInt(), ...p.properties },
        author: { id: a.identity.toInt(), ...a.properties },
        comments
      };
    });

    res.json({ feed: items });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

// 📌 Obter um post específico com comentários (GET /posts/:postId)
router.get('/posts/:postId', async (req, res) => {
  const { postId } = req.params;
  const session = driver.session();

  try {
    const result = await session.run(
      `MATCH (p:Post) WHERE id(p) = toInteger($postId)
       OPTIONAL MATCH (a:User)-[:POSTED]->(p)
       OPTIONAL MATCH (c:User)-[cm:COMMENTED]->(p)
       WITH p, a AS author,
            collect(CASE WHEN cm IS NULL THEN NULL ELSE { user: c, text: cm.text, createdAt: cm.createdAt } END) AS rawComments
       WITH p, author, [rc IN rawComments WHERE rc IS NOT NULL] AS comments
       RETURN p AS post, author, comments`,
      { postId }
    );

    if (result.records.length === 0) {
      return res.status(404).json({ error: 'Post não encontrado.' });
    }

    const rec = result.records[0];
    const p = rec.get('post');
    const a = rec.get('author');
    const comments = rec.get('comments').map(item => ({
      user: { id: item.user.identity.toInt(), ...item.user.properties },
      text: item.text,
      createdAt: item.createdAt
    }));

    res.json({
      post: { id: p.identity.toInt(), ...p.properties },
      author: a ? { id: a.identity.toInt(), ...a.properties } : null,
      comments
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  } finally {
    await session.close();
  }
});

module.exports = router;
