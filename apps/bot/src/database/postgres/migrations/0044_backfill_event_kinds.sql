-- Les mini-jeux d'événements ajoutés après coup (0033, 0034) n'ont changé que la valeur par défaut de `kinds` : les
-- serveurs qui avaient déjà enregistré leurs réglages gardaient l'ancienne liste, donc ne voyaient jamais les nouveaux.
-- Un serveur qui avait gardé EXACTEMENT la liste complète d'une époque (les 4 premiers, ou les 7 de 0033) n'a pas fait de
-- choix : il reçoit la liste complète. Les listes personnalisées ne sont pas touchées.
UPDATE random_event_settings
SET kinds = ARRAY['flag', 'hangman', 'math', 'money_drop', 'quiz', 'react', 'riddle', 'sequence', 'typing', 'unscramble', 'xp_drop']::text[]
WHERE (SELECT array_agg(k ORDER BY k) FROM unnest(kinds) AS k)
  IN (ARRAY['hangman', 'math', 'money_drop', 'xp_drop']::text[], ARRAY['hangman', 'math', 'money_drop', 'riddle', 'typing', 'unscramble', 'xp_drop']::text[]);
