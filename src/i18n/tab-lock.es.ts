// Spanish strings for the single-tab screens and the hand-over question. Same keys as tab-lock.en.ts (TypeScript checks this). A native
// Spanish speaker should review them before release.
import type { tabLockEn } from './tab-lock.en';

type Table = { [K in keyof typeof tabLockEn]: string };

export const tabLockEs: Table = {
  tlChecking: 'Comprobando…',
  tlCheckingBody: 'Comprobando que solo una pestaña use ProductivityPet.',

  tlBlockedTitle: 'ProductivityPet está abierto en otra pestaña',
  tlBlockedBody: '¿Quieres seguir jugando aquí? Tus mascotas y tu progreso se conservarán.',
  tlSwitchHere: 'Cambiar a esta pestaña',

  tlAskingTitle: 'Cambiando a esta pestaña…',
  tlAskingBody: 'Un momento. Tus mascotas y tu progreso se están guardando con seguridad.',

  tlUnansweredTitle: 'La otra pestaña no responde',
  tlUnansweredBody: 'Tu progreso guardado anteriormente está a salvo, pero los cambios sin guardar en la otra pestaña podrían perderse.',
  tlAskAgain: 'Intentar de nuevo',

  tlDeclinedTitle: 'La otra pestaña está ocupada',
  tlDeclinedBody: 'Mantuvo el control, así que no se cambió nada. Inténtalo de nuevo en un momento.',
  tlSaveFailedTitle: 'La otra pestaña no pudo terminar de guardar',
  tlSaveFailedBody: 'Tu progreso está a salvo allí. Inténtalo de nuevo en un momento o cambia de todos modos. Lo que esa pestaña aún no hubiera guardado se perdería.',
  tlSwitchAnyway: 'Cambiar de todos modos',
  tlNotReadyTitle: 'La otra pestaña no está lista',
  tlNotReadyBody: 'Espera un momento y vuelve a intentarlo.',

  tlFreeTitle: 'ProductivityPet está libre',
  tlFreeBody: 'La otra pestaña se cerró. Ya puedes seguir jugando aquí.',
  tlUseThisTab: 'Cambiar a esta pestaña',

  tlSwitchingTitle: 'Cambiando a esta pestaña…',
  tlSwitchingBody: 'Un momento. ProductivityPet se está abriendo aquí.',

  tlReleasedTitle: 'ProductivityPet pasó a otra pestaña',
  tlReleasedBody: 'Antes se guardó todo, así que tus mascotas y tu progreso están a salvo. Puedes volver aquí cuando quieras.',
  tlLostTitle: 'Esta pestaña ya no está activa',
  tlLostBody: 'ProductivityPet se está usando en otra pestaña, así que desde esta ya no se guarda nada más. Tus mascotas y tu progreso están a salvo.',

  tlUnsupportedInsecureTitle: 'Esta dirección no es segura',
  tlUnsupportedInsecureBody: 'ProductivityPet necesita una dirección segura para asegurarse de que solo una pestaña lo use. Ábrelo desde https:// o desde http://localhost.',
  tlUnsupportedNoLocksTitle: 'Este navegador no puede limitarse a una pestaña',
  tlUnsupportedNoLocksBody: 'Este navegador no admite lo que ProductivityPet necesita para asegurarse de que solo una pestaña lo use. Prueba con un navegador actualizado.',
  tlUnsupportedNoStorageTitle: 'Este navegador no deja que ProductivityPet guarde',
  tlUnsupportedNoStorageBody: 'Guardar está bloqueado (una ventana privada o un ajuste del navegador). Permítelo para este sitio y vuelve a cargar la página.',

  tlHandoffTitle: 'Otra pestaña quiere usar ProductivityPet',
  tlHandoffBody: 'Si la dejas, esta pestaña guarda todo y vuelve a la lista de jugadores. Después la otra pestaña toma el control.',
  tlHandoffUnfinished: 'Esto todavía no está guardado y se perderá:',
  tlHandoffLet: 'Dejar que la otra pestaña tome el control',
  tlHandoffKeep: 'Seguir usando esta pestaña',
  tlHandoffSaving: 'Guardando todo…',
  tlHandoffFailedTitle: 'No se pudo guardar con seguridad',
  tlHandoffFailedBody: 'Algunos cambios no se pudieron guardar, así que esta pestaña mantiene el control y no se perdió nada.',
};
