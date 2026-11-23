// Textos en español del tutorial para padres (Fase 13h-1: los diez pasos; la invitación, Repetir y las tareas de mentira llegan en los siguientes puntos). Mismas claves
// que parent-tutorial.en.ts (TypeScript lo comprueba). Conviene que una persona de habla hispana nativa lo revise antes de publicar.
import type { parentTutorialEn } from './parent-tutorial.en';

type Table = { [K in keyof typeof parentTutorialEn]: string };

export const parentTutorialEs: Table = {
  ptWelcomeTitle: '¡Bienvenido a Familia! 👋',
  ptWelcomeText: 'Aquí cuidas las tareas y los ajustes de tus hijos. Este recorrido rápido te muestra lo principal. Nada de lo que hagas en el recorrido cambia nada de verdad.',

  ptSpaceTitle: 'Mi espacio y Familia',
  ptSpaceText: 'Mi espacio son tus propias mascotas y tareas. Familia, donde estás ahora, sirve para cuidar a tus hijos. Puedes cambiar entre las dos aquí cuando quieras.',

  ptChildrenTitle: 'Tus hijos',
  ptChildrenText: 'Cada hijo tiene una tarjeta. Ábrela para ver sus mascotas y lo que ha estado haciendo. Es solo para mirar, así que nada puede cambiar por accidente.',

  ptSettingsTitle: 'Ajustes de la familia',
  ptSettingsText: 'En los ajustes de la familia gestionas todo. Toca el botón brillante para abrirlos.',

  ptManageTitle: 'Gestionar a los hijos',
  ptManageText: 'Aquí puedes añadir a un hijo, cambiarle el nombre o archivarlo. Archivar oculta a un hijo sin borrar nada.',

  ptAssignTitle: 'Asignar una tarea',
  ptAssignText: 'Elige a un hijo, escribe una tarea y decide su recompensa; luego asígnala. Tu hijo la verá en sus Tareas. Prueba una de mentira aquí abajo: no se crea nada real.',

  ptApproveTitle: 'Aprobar una tarea',
  ptApproveText: 'Cuando tu hijo termina una tarea, esta espera tu visto bueno. Puedes aprobarla o devolverla para que lo intente otra vez. Una tarea aprobada paga sus Paw Tokens a tu hijo la próxima vez que abra su espacio. Prueba una de mentira aquí abajo: no se aprueba ni se paga nada real.',

  ptRewardsTitle: 'Recompensas',
  ptRewardsText: 'Elige cuántos Paw Tokens valen una tarea normal y una tarea importante. Aun así, puedes cambiar la recompensa de una tarea cuando la asignes.',

  ptChildSettingsTitle: 'Ajustes del hijo y seguridad de las mascotas',
  ptChildSettingsText: 'Elige si un hijo puede añadir sus propias tareas, si sus tareas necesitan tu aprobación y si sus mascotas juegan en modo Suave o Clásico. El recorrido solo mira: no se cambia nada.',

  // Fase 13h-2: la invitación, Repetir y las piezas de la propia interfaz del recorrido
  ptOfferTitle: '¡Bienvenido al modo Familia!',
  ptOfferText: '¿Quieres un recorrido rápido por cómo gestionar las tareas y los ajustes de tu familia?',
  ptOfferTake: 'Hacer el recorrido',
  ptOfferLater: 'Quizá más tarde',
  ptReplayTitle: 'Repetir el recorrido para padres',
  ptReplayBody: 'Vuelve a ver el recorrido rápido de Familia cuando quieras. No cambia nada de tus hijos, tareas ni ajustes.',
  ptReplayButton: 'Repetir el recorrido',
  ptDialogLabel: 'Recorrido para padres',
  ptPausedTitle: 'Recorrido para padres en pausa',
  ptMissingNote: 'Ahora no hay nada que resaltar: esta parte aparece cuando tu familia la necesite.',
  ptSkipAskText: 'Puedes repetir el recorrido cuando quieras desde el panel de Familia.',

  // Fase 13h-3: las dos tarjetas de práctica DE MENTIRA (no se crea, aprueba, envía ni paga nada real)
  ptPracBadge: 'Solo de mentira',
  ptPracNote: 'Solo práctica. No se crea, aprueba ni paga nada real.',
  ptPracChildLabel: 'Hijo de mentira',
  ptPracChildA: 'Robin',
  ptPracChildB: 'Casey',
  ptPracTask: 'Práctica: Ordenar tu escritorio',
  ptPracAssign: 'De mentira: Asignar tarea',
  ptPracAssigned: '¡Asignada! (de mentira)',
  ptPracAssignedNote: 'La tarea «{task}» se asignó a {name}. De verdad, una tarea que asignas aparece en la lista de Tareas de ese hijo.',
  ptPracSubmitted: '{name} dice: ¡Ya lo hice!',
  ptPracWaiting: 'Esperando tu visto bueno',
  ptPracApprove: 'Aprobar',
  ptPracSendBack: 'Devolver',
  ptPracApproved: '¡Aprobada! (de mentira)',
  ptPracApprovedNote: 'De verdad, la tarea quedaría aprobada. Sus Paw Tokens se añaden en la propia sesión del hijo, la próxima vez que la abra. Ahora no se pagó nada.',
  ptPracSentBack: '¡Devuelta! (de mentira)',
  ptPracSentBackNote: 'De verdad, la tarea volvería a la lista de pendientes del hijo para que lo intente y la entregue otra vez. No se dan Paw Tokens por ella.',
  ptPracAgain: 'Probar la otra opción',
  ptPracStartOver: 'Empezar de nuevo',

  ptPinTitle: 'Tu PIN y Repetir',
  ptPinText: 'Tu PIN de padre o madre mantiene esta zona cerrada para los niños y se bloquea de nuevo cuando sales. El recorrido nunca muestra ni pide tu PIN. Puedes repetir este recorrido cuando quieras desde el panel de Familia.',
};
