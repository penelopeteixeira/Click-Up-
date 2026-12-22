// Endereço e chave do projeto no Supabase.
// Sem eles, ou abrindo o arquivo com dois cliques, o site entra em modo de teste.
//
// A chave "publishable" pode ficar pública: quem protege as tarefas é o login e as regras do banco.
// Nunca coloque aqui a chave "secret".
const CONFIG = {
  supabaseUrl: 'https://wwxhynbwxgbjbvsbjfki.supabase.co',
  supabaseChave: 'sb_publishable_9rVReyms_VL9BhlDKVMwgA_cYDTWdSz',

  // Hora em que o dia vira e as rotinas não feitas são reagendadas. 0 = meia-noite.
  // Com 4, por exemplo, o que for feito até as 4h ainda conta para o dia anterior.
  horaDaVirada: 0,
};
