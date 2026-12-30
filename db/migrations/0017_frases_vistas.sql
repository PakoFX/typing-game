-- Las últimas carreras de cada cuenta, para no repetirle frases de una sala a otra.
CREATE INDEX ix_rr_user_reciente ON round_results(user_id, round_id DESC);
