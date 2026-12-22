# Reversión preventiva · App 1.7.10 · Visitas 1.14.2

Esta rama **no está publicada**. Contiene el código de la App 1.7.4 y Visitas 1.10.0 con números mayores, porque la
aplicación instalada rechaza un número de App menor. Frente a `8e0612a`, el código publicado solo cambia en los números
de versión y sus notas.

- No restaura bases ni toca Supabase, R2, IndexedDB ni la cola pendiente.
- Para activarla: PR de esta rama a `main`, Release Gate en verde y «Create a merge commit».
- Mientras esté activa, las fotos de la papelera vuelven a verse y los borradores sin terminar no se muestran. No se pierden.
