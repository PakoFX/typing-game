-- El récord privado del modo solo y el público, medido por el servidor, conviven:
-- con un único índice, uno declarado borraba al verificado.
DROP INDEX ux_ghost_pb;
CREATE UNIQUE INDEX ux_ghost_pb ON ghosts(user_id, phrase_id, visibility) WHERE is_pb = 1;
