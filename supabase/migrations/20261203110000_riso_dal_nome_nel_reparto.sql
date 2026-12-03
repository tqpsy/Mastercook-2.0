-- La pulizia una tantum di 20261201120000 ha dato a ogni ingrediente della famiglia l'emoji del suo
-- reparto: per «Pasta, riso e farine» è 🍝, che non distingue il riso dalla pasta. Qui si guarda il nome.
update public.ingrediente
   set emoji = '🍚'
 where famiglia_id is not null
   and reparto = 'pasta_riso'
   and emoji = '🍝'
   and nome ~* '\y(riso|risotto|basmati|carnaroli|arborio|vialone|parboiled|venere|jasmine|originario)\y';
