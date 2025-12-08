require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const userRoutes = require('./routes/userRoutes'); // Importa as rotas de usuários
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./swagger.json');

const app = express();

app.use(cors());
app.use(bodyParser.json());

// Swagger UI acessível em /api-docs
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument, { explorer: true }));

// 📌 Importa as rotas corretamente
app.use('/users', userRoutes);  // Todas as rotas dentro de `userRoutes.js` são prefixadas com `/users`
app.use(userRoutes); // Adiciona a possibilidade de chamadas diretas (ex: `/common/city/Paris`)

const PORT = process.env.PORT || 3010;
app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
