# RCA — DARK BOT ligado, mas sem responder no Northflank

**Data:** 17/12/2026
**Serviço:** `dark-bot` · **Commit em produção durante a análise:** `96803d7`
**Estado:** causa confirmada no receptor Baileys; correção proposta no branch `fix/northflank-status-ack`.

## Sintoma observado

O domínio público e o dashboard respondiam. `GET /health` devolvia HTTP 200 com MongoDB ligado e o socket WhatsApp em `connected`, mas `messages=0`, `commands=0`, fila `0/50` e `voando=0`. A memória estava por volta de 265 MB. O serviço do Northflank tinha uma única instância, sem evidência de reinícios por OOM ou de escalamento horizontal.

Nos logs de runtime, o socket fechava com `Fechado (500): Stream Errored (ack)`, reconectava e voltava a marcar `connected`. Isso repetia-se aproximadamente a cada 50 minutos. Logo após algumas reconexões, apareciam `MessageCounterError: Key used already or never filled` e `Failed to decrypt message with any known session`. Depois da última ligação, os pings HTTP continuavam a responder, mas não havia novas mensagens contabilizadas.

## Causa raiz

O motor principal em `src/bot/whatsapp.js` é o alias `baileys-v6`, fixado em Baileys 6.7.24. O ficheiro instalado `lib/Socket/messages-recv.js` registava handlers para `message`, `call`, `receipt`, `notification` e `ack,class:message`, mas não para o stanza de topo `status` (`CB:status`). Também não incluía `status` na fila de nós offline.

O WhatsApp passou a enviar atualizações de status como stanzas `<status>` de topo, distintas das mensagens `status@broadcast`. Sem um ACK para esse stanza, o WhatsApp termina o stream com `Stream Errored (ack)` perto dos 50 minutos e pode reter mensagens recebidas. O socket pode então aparecer como `connected` após a reconexão, mesmo sem entregar `messages.upsert` à aplicação. Por isso o bot fica parado **antes do `messageRouter`**: não é uma fila cheia, nem o handler de comandos, nem o dashboard.

O padrão e a correção correspondem ao problema descrito em [WhiskeySockets/Baileys #2858](https://github.com/WhiskeySockets/Baileys/issues/2858) e à proposta de ACK por `processNode` com fila offline em [PR #2883](https://github.com/WhiskeySockets/Baileys/pull/2883).

O `MessageCounterError` aparece após a reconexão e é compatível com a red entrega de mensagens cifradas pendentes; os logs não permitem atribuir-lhe a causa inicial do bloqueio. A evidência mais forte para a causa raiz é a repetição de `Stream Errored (ack)` em intervalos de cerca de 50 minutos junto à ausência de novos `messages.upsert`.

## Correções incluídas

1. `scripts/patch-baileys-status-ack.js` aplica, no `postinstall`, um patch idempotente ao Baileys 6.7.24 usado pelo socket principal:
   - reconhece `CB:status` e chama `processNode`;
   - processa stanzas de status offline pela fila ordenada existente;
   - envia ACK com `sendMessageAck`, preservando `class`, `type` e demais atributos suportados;
   - captura falhas de ACK sem deixar a fila offline presa;
   - falha o build se a versão/âncoras mudarem, em vez de iniciar silenciosamente sem a correção.
2. `src/bot/sessionBackup.js` primeiro passava pares ao Mongoose `Map`; mesmo após trocar por objeto, nomes Signal com ponto (`session-…:1.0@…`) continuavam a falhar. O backup agora usa `Mixed` com lista `{ fileName, content }` e restaura também formatos antigos de objeto/Map/pares.
3. O erro de backup era impresso com `e.message`, que incluía o valor serializado e, portanto, chaves privadas da sessão. O log e a resposta agora omitem detalhes da exceção.

## Verificação realizada

- `npm ci --omit=dev` em cópia limpa, Node 22 e **sem `git` no PATH**: passou (526 pacotes); o `postinstall` aplicou o patch.
- O primeiro build no Northflank falhou porque o Dockerfile copiava `scripts/` só depois de `npm ci`, enquanto o `postinstall` já executava o patch. O Dockerfile agora copia o patch script antes de `npm ci`; a mesma ordem de camadas passou em contexto limpo sem `git` (44 s, 526 pacotes).
- `test:baileys-status-ack`, `test:session-backup-shape`, `test:baileys`, `test:asessions`, `test:syntax` e `test:ejs`: passaram.
- `test-channel-and-status-fixes` falha num caso de moderação de status de grupo. A mesma falha foi reproduzida no commit original `96803d7`; não é introduzida por esta correção.
- Não foi feito emparelhamento nem envio de mensagem a uma conta real durante o teste local.

## Depois do merge/deploy

1. Manter **uma instância** do serviço.
2. Fazer um único redeploy da imagem construída a partir do branch/commit com a correção.
3. Confirmar no build log: `top-level status acknowledgements ... applied`.
4. Confirmar em `/health` que `bot=connected`; enviar manualmente uma mensagem de teste ao bot e conferir que `messages` e `commands` sobem. A ausência de mensagens em períodos ociosos não é, por si só, falha.
5. Observar os logs por mais de 60 minutos: não deve haver o ciclo periódico `Stream Errored (ack)`; `messages.upsert` deve voltar a chegar.

## Ação de segurança necessária

Os logs antigos do Northflank registaram o erro de validação do backup com o conteúdo completo dos documentos de autenticação (incluindo material de chave Signal/WhatsApp). Considerar a sessão WhatsApp e os dois tokens fornecidos em ficheiros de texto como expostos. Depois do redeploy, revogar/gerar novamente o token de API do Northflank e o PAT do GitHub, e remover este dispositivo vinculado do WhatsApp antes de emparelhar uma sessão nova. Não publicar logs antigos; apagar/limitar o seu acesso conforme a política da equipa.
