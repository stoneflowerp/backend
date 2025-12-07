// backend/routes/clients.js

const express = require('express');
const router = express.Router();

// ✅ Buscar CNPJ via backend (sem CORS)
router.get('/cnpj/:cnpj', async (req, res) => {
  try {
    const { cnpj } = req.params;
    const cleanCNPJ = cnpj.replace(/\D/g, '');

    if (cleanCNPJ.length !== 14) {
      return res.status(400).json({
        error: 'CNPJ deve conter 14 dígitos',
      });
    }

    const response = await fetch(
      `https://receitaws.com.br/v1/cnpj/${cleanCNPJ}`,
      {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0 (StoneFlow ERP)',
        }
      }
    );

    if (!response.ok) {
      return res.status(response.status).json({
        error: 'CNPJ não encontrado',
      });
    }

    const data = await response.json();

    if (data.status === 'ERROR' || data.status === '404') {
      return res.status(404).json({
        error: data.message || 'CNPJ não encontrado',
      });
    }

    // Retornar dados mapeados
    res.json({
      razaoSocial: data.nome || '',
      nomeFantasia: data.fantasia || '',
      documento: cleanCNPJ,
      inscEstadual: data.inscricao_estadual || '',
      email: data.email || '',
      phone: data.telefone || '',
      segmento: data.cnae_descricao || '',
      logradouro: data.logradouro || '',
      numero: data.numero || '',
      complemento: data.complemento || '',
      bairro: data.bairro || '',
      cidade: data.municipio || '',
      estado: data.uf || '',
      cep: data.cep || '',
      dataAbertura: data.abertura || '',
      status: data.status || 'OK',
    });
  } catch (error) {
    console.error('Erro ao buscar CNPJ:', error);
    res.status(500).json({
      error: 'Erro ao buscar CNPJ: ' + error.message,
    });
  }
});

// ✅ EXPORTS CORRETO
module.exports = router;
