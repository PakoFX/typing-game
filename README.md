# Caballos

[![En línea](https://img.shields.io/website?url=https%3A%2F%2Fcaballos.pakofx.online&label=caballos.pakofx.online)](https://caballos.pakofx.online)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-20232A?logo=react&logoColor=61DAFB)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)

> Carreras de mecanografía en tiempo real para hasta cien personas. El navegador no reporta resultados: envía pulsaciones, y el servidor calcula el avance, los tiempos y la clasificación.

| | |
| --- | --- |
| **En producción** | https://caballos.pakofx.online |
| **Protocolo de la sala** | [`src/shared/protocol.ts`](src/shared/protocol.ts) |
| **Reglas de tecleo** | [`src/shared/typing-rules.ts`](src/shared/typing-rules.ts) |
| **Versiones** | [`CHANGELOG.md`](CHANGELOG.md) |
| **Pendientes** | [`TODO.md`](TODO.md) |

---

## Qué hace

**Modos de juego**

| Modo | Cómo funciona |
| --- | --- |
| Sala | De 1 a 100 personas (6 en ranked). Puede ser pública, con contraseña, solo para amigos o solo con código o enlace. Se puede jugar como invitado, sin cuenta, y completar la sala con bots de cuatro niveles |
| Ranked | Empareja a partir de 3 personas, o de 2 si la espera pasa de 45 segundos. Requiere cuenta. Las rondas empiezan solas |
| Reto del día | La misma frase para todos, nueva cada medianoche del centro de México. Cuenta el mejor intento |
| Contrarreloj | Una persona contra la grabación de su mejor marca en esa frase, o contra la de otra persona mediante un enlace |
| Práctica | Frases elegidas según las teclas que más falla cada cuenta |
| Grada | Un enlace permite ver una sala en vivo sin ocupar lugar |

**Reglas de la carrera**

- Quien organiza la sala elige rondas (1, 3 o 5), idioma, categoría (16 o una mezcla), dificultad, límite de tiempo y variante: normal, muerte súbita o por vidas (de 1 a 10).
- Tres errores en la misma palabra provocan un tropiezo: un segundo sin poder teclear.
- Cada ronda reparte 25, 18, 15, 12, 10 y 8 puntos según el orden de llegada. Quien no termina no suma.
- En las salas, menos en ranked, se pueden activar los poderes: cada palabra sin error da un punto; el lodo y el escudo cuestan 4, y el lodo para todos, 7. El lodo frena a un rival y el escudo lo detiene. Ninguno adelanta posiciones, y antes de la primera carrera se explica cómo se usan.
- Se puede entrar con la carrera empezada, menos en ranked: se sale desde el principio y sin tiempo extra.
- Quien pierde la conexión o se sale puede volver a la misma carrera mientras siga, con su avance. No se le espera para terminarla. Si se van todos los rivales gana quien queda: en ranked al momento, en las demás salas al cerrar la ronda.
- Al terminar, quien organiza puede pedir la revancha, y cualquier jugador puede llevar a todos de vuelta a la sala.
- Quien pierde la conexión tiene 15 segundos para volver a la carrera con su avance.

**Cuentas y clasificaciones**

- Entrada con usuario y contraseña o con Google. El correo es opcional, permite recuperar la cuenta y no se muestra a nadie.
- Amigos por usuario o desde la sala; se ve quién está en línea y en qué sala, y se les invita desde la tuya.
- Cualquier cuenta se puede borrar desde su ficha.
- Perfil con historial, promedio de palabras por minuto, precisión, victorias y podios.
- Tablas de mejor marca, del día, de victorias y de ranked. Solo entran tiempos medidos por el servidor; los del contrarreloj son privados.
- La ficha separa las estadísticas de celular y de computadora, y en la partida se ve con qué juega cada quien.
- Establo con monturas y sombreros que se ganan jugando. Son solo adorno. Vencer a los bots no cuenta como victoria.
- Rating Elo por temporadas de 30 días, con 10 partidas de colocación. Al cambiar de temporada se conserva la mitad de la distancia a 1200.

### Capturas

| | |
| --- | --- |
| ![Sala de espera](docs/capturas/01-sala.png) | ![Carrera en curso](docs/capturas/02-carrera.png) |
| Sala: participantes, colores y reglas | Carrera: pista, frase y posición de los rivales |
| ![Resultados de la ronda](docs/capturas/03-resultados.png) | <img src="docs/capturas/04-carrera-celular.png" alt="Carrera en una pantalla de 360 px" width="260"> |
| Resultados de la ronda | La misma carrera en una pantalla de 360 px |

---

## Stack

| Capa | Tecnología |
| --- | --- |
| Servidor | Cloudflare Workers · TypeScript |
| Salas y emparejamiento | Durable Objects con SQLite y WebSockets con hibernación |
| Base de datos | Cloudflare D1 (SQLite) |
| Web | React 19 · SWR · CSS propio · Phosphor Icons |
| Sonido | Web Audio API |
| Herramientas | Bun (compilación y pruebas) · Wrangler (desarrollo y despliegue) |
| Pruebas | `bun test` · Vitest dentro del runtime de Workers |

---

## Arquitectura

El servidor y el navegador ejecutan la misma máquina de estados. El navegador la usa para responder al instante; el servidor, para decidir. Si los dos difieren, el servidor envía el estado oficial y el navegador lo adopta.

```mermaid
flowchart LR
  N[Navegador] -- HTTPS --> W[Worker]
  N -- WebSocket --> W
  W -- sesión verificada --> S[RaceRoom<br/>una instancia por sala]
  W --> M[Matchmaker<br/>cola de ranked]
  S -- bandeja de salida --> D[(D1)]
  W --> D
  S -- libera a los jugadores --> M
```

```
src/shared/            Reglas puras: tecleo, puntos, Elo, fantasmas y protocolo
src/worker/            Servidor
  do/RaceRoom.ts       Coordinador de una sala
  do/room/             Reglas de la sala, alarmas, conexiones y guardado
  do/Matchmaker.ts     Cola de ranked
  routes/              Rutas HTTP y entrada del WebSocket
  jobs/                Cierre de temporadas y limpieza, cada 5 minutos
  lib/                 Sesiones, contraseñas y límites de intentos
src/client/            Aplicación React
  engine/              Entrada de teclado, conexión y sonido
  state/               Estado de la sala y hooks de carrera
  screens/             Pantallas
db/migrations/         Migraciones SQL, solo hacia adelante
tests/                 shared, client y worker
scripts/               Generación de frases y partidas simuladas
```

### Reglas que no se negocian

- El cliente nunca envía un índice, un tiempo ni un resultado: solo pulsaciones. El servidor las valida contra su propia copia de la frase.
- Ninguna pulsación se descarta en silencio. Si algo no se aplica, se envía una corrección con el estado oficial.
- El juego no espera a la base de datos: los resultados se guardan primero en la sala y se escriben después, con reintentos. Repetir una escritura no duplica puntos ni Elo.
- La posición en el texto se cuenta en puntos de código, no en unidades UTF-16.
- Las migraciones se aplican antes de publicar la versión que las usa.

---

## Seguridad

- Sesión opaca en cookie `HttpOnly`, de 30 días. En la base solo se guarda su hash SHA-256.
- Contraseñas con PBKDF2-SHA256, 100,000 iteraciones y sal por cuenta.
- Entrada con Google mediante código, PKCE, `state` y `nonce`. Solo se solicitan el identificador y el correo.
- Enlaces de correo de un solo uso: 30 minutos para cambiar la contraseña y 24 horas para confirmar la dirección. En la base solo se guarda su hash.
- Bloqueo progresivo por cuenta y por dirección tras varios intentos fallidos.
- Cambiar la contraseña cierra todas las sesiones anteriores.
- Las peticiones que modifican datos y la apertura del WebSocket exigen el mismo origen.
- A una sala de ranked solo entran las cuentas que asignó el emparejamiento.

---

## Calidad

| Pruebas | Qué revisan |
| --- | --- |
| Reglas y cliente | Tecleo, puntos, Elo, códec de fantasmas, protocolo y estado de la interfaz |
| Servidor | Salas, reconexión, emparejamiento, temporadas, cuentas y persistencia, dentro del runtime de Workers |
| Partidas simuladas | Carrera completa, desconexión a media carrera y una partida de ranked de tres cuentas |

---

## Créditos

- Autoría y desarrollo: Pako ([@PakoFX](https://github.com/PakoFX)).
- Coautoría: JoseSantes ([@JoseSantesDsaix](https://github.com/JoseSantesDsaix)), reescritura sobre Cloudflare con servidor autoritativo, cuentas, ranked y fantasmas.
- Agradecimiento especial: [WanderTheWeeb](https://github.com/WanderTheWeeb).
- Música: «Moonchild», de M72.
- Monturas y sombreros: dibujos de [Noto Emoji](https://github.com/googlefonts/noto-emoji), de Google (licencia Apache 2.0).

## Derechos

**© 2026 Francisco Xavier Viveros Salmones y JoseSantes. Todos los derechos reservados.** El repositorio es público solo para consulta: no tiene licencia de uso, así que nadie puede copiar, modificar ni reutilizar su código, documentación o diseño sin permiso escrito de sus autores. Detalle en [`LICENSE`](LICENSE).

La música, las bibliotecas, las tipografías y los iconos de terceros conservan sus propios derechos y licencias.
