# Click Upê

Tarefas pessoais no computador e no celular, com a mesma conta Google nos dois.

## Começar

- **No computador:** abra o site e entre com o Google.
- **No Android:** abra o site no Chrome e toque em **⋮ > Adicionar à tela inicial > Instalar**. Pelo ícone, ele abre sem a barra de endereço.

## Tarefas

- **Criar:** escreva em **+ tarefa**, no fim de uma coluna, e tecle Enter. Para preencher tudo de uma vez, use **+ Nova** (no celular, o **+** roxo).
- **Editar ou excluir:** clique na tarefa.
- **Mudar de status:** arraste para outra coluna. No celular, segure um instante antes de arrastar.
- **Concluir:** use **Done ✅** ou arraste para **Feito hoje**. Se foi sem querer, clique em **Desfazer**.
- **Ler a descrição:** passe o mouse no **≡** da tarefa ou, no celular, toque nele.

**Feito hoje** mostra só o que foi concluído no dia e esvazia à meia-noite.

## Rotinas

Só **Daily Routine** e **Scheduled Routine** têm data, e a data sempre se repete: a cada tantos dias, em dias da semana ou por mês (como "no dia 10" ou "na 2ª quarta").

| O que aconteceu | O que o site faz |
| --- | --- |
| Você concluiu | Marca a próxima data |
| O dia virou sem fazer | Pula para a próxima data, sem confete |
| O dia virou e a rotina é **mensal** | Espera no quadro, com a data original, até você fazer |

## Visualizações e filtros

Cada aba do topo é uma visualização, com seus próprios filtros.

- **Criar uma:** clique no **+** ao lado das abas.
- **Filtrar, renomear ou excluir:** abra o botão de filtros, ao lado das abas. As mudanças são salvas sozinhas.
- **Trocar entre quadro e lista:** use o botão à esquerda dos filtros.
- **Pesquisar:** use o campo do topo (no celular, a lupa).

## Se algo der errado

- **Não salva:** confira a internet. O site não grava sem conexão.
- **Não carrega depois de dias sem uso:** o plano gratuito do Supabase pausa projetos parados. Abra o [painel](https://supabase.com/dashboard/project/wwxhynbwxgbjbvsbjfki) e clique em **Resume project**. As tarefas não se perdem.
- **Aparece "Modo de teste":** você abriu o arquivo `index.html`, não o site. O que criar ali fica só naquele navegador.

## Ao mexer nos arquivos

- O site é atualizado alguns minutos depois do push.
- A chave em `js/config.js` pode ser pública. A chave *secret* do Supabase e o *Client Secret* do Google nunca entram aqui.
- Para o dia virar mais tarde, mude `horaDaVirada` em `js/config.js`. Com `4`, vira às 4h.
