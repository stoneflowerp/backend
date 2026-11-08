# Dados de teste com Faker

O arquivo `seedTestData.js` usa `@faker-js/faker` em português brasileiro. Por padrão, cria uma empresa isolada `faker-demo`. Com `--tenant-id`, acrescenta dados a uma empresa existente.

Por padrão: 150 clientes com endereços e contatos, 12 usuários nos cinco perfis, 240 aparelhos ligados aos clientes corretos, 120 itens com saldo inicial e histórico, três locais, 12 serviços, checklist, 120 OS, faturas e recebimentos, 40 leads, oportunidades e tarefas.

Os cenários incluem OS abertas, em andamento, pendentes, concluídas e canceladas; reservas pendentes/consumidas/devolvidas; estoque abaixo do mínimo; faturas emitidas, rascunhos, pagas, parcialmente pagas, vencidas e canceladas. As operações de estoque, OS e financeiro usam os serviços da aplicação, dentro de uma transação externa. Os dados de contato usam o domínio reservado `example.test`. Nenhuma mensagem, cobrança PIX ou nota fiscal é enviada/emitida.

## Executar

Na pasta `backend`:

```powershell
# Somente prévia. Não conecta ao banco.
npm run seed:test

# Prepare uma conexão separada de testes e edite as credenciais.
Copy-Item .env.test.example .env.test

# Após preparar o schema desse banco, grave os dados.
npm run seed:test -- --apply
```

O banco precisa existir e ter o schema Prisma da aplicação. Aplique as migrações nele pelo procedimento habitual, conferindo que a conexão aponta para testes. O script lê **apenas `TEST_DATABASE_URL` de `.env.test` ou do ambiente**; não usa `DATABASE_URL` do `.env` da aplicação. Para outro arquivo, use `--env-file caminho`.

`NODE_ENV=production` bloqueia a gravação. Banco remoto com nome genérico, como `postgres`, exige `--allow-remote-test-database` após conferir que é uma instância exclusiva de homologação.

## Quantidades e repetição

```powershell
# Lote menor
npm run seed:test -- --apply --clients 20 --equipments 30 --items 15 --orders 20 --leads 10

# Lote novo, em outra empresa fictícia, sem apagar o anterior
npm run seed:test -- --apply --run-id teste-2 --seed 123

# Dataset com data de referência reproduzível (hoje ou anterior)
npm run seed:test -- --date 2026-11-06 --seed 42
```

Opções: `--tenant-id`, `--clients`, `--users` (mínimo 5), `--equipments`, `--items`, `--orders`, `--leads`, `--seed`, `--run-id`, `--date`, `--env-file`, `--dry-run`, `--apply`. Ajuda: `npm run seed:test -- --help`.

## Popular uma empresa existente

```powershell
# Prévia para a empresa 2, sem conexão com o banco
npm run seed:test -- --tenant-id 2 --run-id lote-01 --clients 10 --equipments 15 --items 10 --orders 10 --leads 5

# Grava somente nessa empresa, no banco definido em TEST_DATABASE_URL
npm run seed:test -- --tenant-id 2 --run-id lote-01 --clients 10 --equipments 15 --items 10 --orders 10 --leads 5 --apply
```

Troque `2` pelo ID da empresa no banco de testes. Esse modo acrescenta cadastros e usuários fictícios, preserva o cadastro e a assinatura do tenant e usa a numeração normal das OS da empresa. O mesmo lote é recusado na mesma empresa. Para outro lote, use um novo `--run-id`. Pelo JavaScript, passe o mesmo objeto `options` com `tenantId` para `buildPlan(options)` e para `populate(prisma, plan, options, password)`.

Com `--apply`, o script testa a conexão PostgreSQL antes de gravar e informa as etapas e o total de ordens processadas. Se outra operação já estiver com a empresa bloqueada, o seed encerra com um aviso. Pelo túnel SSH, mantenha o terminal do túnel aberto. Para validar o acesso, comece com poucas ordens, pois cada ordem envolve várias consultas ao banco.

Repetir o mesmo `--run-id` é recusado. Não existe `--reset` e nenhum `deleteMany` é executado. Uma falha reverte o lote inteiro. O Faker usa uma seed fixa; a mesma seed, configuração e data produzem o mesmo plano. IDs de banco e hashes de senha são atribuídos durante a gravação.

## Login

Para o run padrão:

- Administrador da empresa: `admin-demo@example.test`
- Administrador: `supervisor-demo@example.test`
- Técnico: `tecnico-demo@example.test`
- Vendas: `vendas-demo@example.test`
- Usuário: `usuario-demo@example.test`
- Senha de teste: `StoneFlowTeste@123`

`SEED_TEST_PASSWORD` permite trocar a senha do lote; uma senha personalizada não é exibida no console. O ID da empresa e os logins criados são mostrados ao concluir. Para testar no app, o **backend em execução também precisa apontar para esse banco de testes**, com seu `JWT_SECRET` configurado.

Dados e documentos são inteiramente fictícios, mesmo quando passam em validações de CPF/CNPJ/IMEI. O script não foi executado com `--apply` durante sua criação; nenhum dado existente foi modificado.
