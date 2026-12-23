-- Una sola temporada activa a la vez, garantizado por la base: buscar y luego
-- insertar permitía que dos peticiones simultáneas crearan dos.
-- Antes se dejan los datos en regla: queda activa solo la más reciente, y un
-- cierre a medias vuelve a empezar (el cursor ahora es un número y repetir
-- páginas no duplica nada).
UPDATE seasons SET state = 'rolling_over'
 WHERE state = 'active'
   AND id <> (SELECT id FROM seasons WHERE state = 'active' ORDER BY starts_at DESC, id DESC LIMIT 1);
UPDATE seasons SET rollover_cursor = NULL WHERE state = 'rolling_over';
CREATE UNIQUE INDEX ux_seasons_active ON seasons(state) WHERE state = 'active';
