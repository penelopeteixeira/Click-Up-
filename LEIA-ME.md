# Click Upê

Site de tarefas pessoais em HTML e JavaScript, com login Google e banco SQL (PostgreSQL, no Supabase).

## Testar sem login

Abra o `index.html` com dois cliques. Ele entra em **modo de teste**: tudo funciona, mas as tarefas ficam só naquele navegador e não passam para o banco depois.

## Ligar o login e o banco

### 1. Banco (feito)

O projeto "Click Upê" no Supabase já tem as tabelas de `banco/schema.sql`, e `js/config.js` já aponta para ele. Não é preciso usar a tela **Connect** nem instalar nada.

A chave *publishable* que está em `js/config.js` pode ficar pública. A chave *secret* nunca deve entrar nestes arquivos.

### 2. Login Google

1. Em <https://console.cloud.google.com/auth/clients>, crie um projeto. Se ele pedir para configurar o app, use o nome "Click Upê", o seu e-mail e o público **External**.
2. Crie um cliente do tipo **Web application**. Em **Authorized redirect URIs**, coloque:
   `https://wwxhynbwxgbjbvsbjfki.supabase.co/auth/v1/callback`
3. Copie o **Client ID** e o **Client Secret**.
4. No [Supabase](https://supabase.com/dashboard/project/wwxhynbwxgbjbvsbjfki/auth/providers), abra **Google**, ative, cole os dois e salve.

O *Client Secret* é uma senha: cole só no Supabase, nunca nestes arquivos nem em conversas.

Se o Google disser que o app está em teste, inclua o seu e-mail em **Audience > Test users**.

### 3. Endereço do site

1. Publique esta pasta em um endereço `https`. No GitHub Pages: no repositório, **Settings > Pages > Deploy from a branch**, branch `main`, pasta `/ (root)`.
2. No Supabase, em [URL Configuration](https://supabase.com/dashboard/project/wwxhynbwxgbjbvsbjfki/auth/url-configuration), coloque o endereço completo do site em **Site URL** e também em **Redirect URLs**.
3. No cliente do Google, coloque o começo do endereço, como `https://SEU-USUARIO.github.io`, em **Authorized JavaScript origins**.

No plano gratuito do GitHub, o Pages exige repositório público. O código fica visível, mas as tarefas não: elas ficam só no banco.

Pronto: abra o endereço no computador e no celular e entre com a mesma conta.

## Usar como app no celular

No Chrome do Android, abra o site e toque em **⋮ > Adicionar à tela inicial > Instalar**. Pelo ícone, ele abre sem a barra de URL. O nome, o ícone e as cores ficam em `manifest.webmanifest` e `icones/`.

## Regras das rotinas

- Só **Daily Routine** e **Scheduled Routine** têm data, e sempre com repetição.
- **Concluiu:** confete, registro em "Feito hoje" e reagendamento para a próxima data.
- **O dia virou sem fazer:** fecha sem confete e reagenda para a próxima data. Fica no histórico do banco como `passou`.
- **Mensais são exceção:** se o dia passar, continuam no quadro com a data original até serem feitas.
- A troca acontece à meia-noite se o site estiver aberto, ou na próxima vez que alguém abrir.
- Para o dia virar mais tarde, mude `horaDaVirada` em `js/config.js`. Com `4`, vira às 4h.

## Bom saber

- O site precisa de internet para salvar.
- O plano gratuito do Supabase pausa projetos com pouco uso por 7 dias. As tarefas não se perdem: basta abrir o painel e clicar em **Resume project**.

## Arquivos

| Arquivo | O que tem |
| --- | --- |
| `index.html`, `estilo.css` | A página e o visual básico |
| `js/config.js` | Endereço do banco e hora da virada |
| `js/regras.js` | Status, recorrência e filtros |
| `js/dados.js` | Leitura e gravação das tarefas |
| `js/festa.js` | Confetes e frases |
| `js/app.js` | A tela |
| `banco/schema.sql` | Tabelas e regras de acesso |
| `testes/regras.test.js` | Testes das datas e filtros (`node --test testes/regras.test.js`) |
| `vendor/` | Bibliotecas de terceiros, com as licenças |
