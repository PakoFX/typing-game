-- Una sola temporada activa a la vez, garantizado por la base: buscar y luego
-- insertar permitía que dos peticiones simultáneas crearan dos.
CREATE UNIQUE INDEX ux_seasons_active ON seasons(state) WHERE state = 'active';
