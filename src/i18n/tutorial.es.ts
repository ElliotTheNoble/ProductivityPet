// Spanish strings for the first-time tutorial. Same keys as tutorial.en.ts (TypeScript checks this). A native Spanish speaker should review them
// before release.
import type { tutorialEn } from './tutorial.en';

type Table = { [K in keyof typeof tutorialEn]: string };

export const tutorialEs: Table = {
  tutSkip: 'Saltar tutorial',
  tutNext: 'Siguiente',
  tutBack: 'Atrás',
  tutFinish: '¡Vamos!',
  tutTapHint: 'Toca el botón brillante',
  tutTakeMe: 'Llévame allí',
  tutStepOf: 'Paso {n} de {total}',
  tutPausedTitle: 'Tutorial en pausa',
  tutResume: 'Continuar',
  tutSkipAskTitle: '¿Saltar el tutorial?',
  tutSkipAskText: 'Puedes repetirlo cuando quieras desde Cuidado y alertas (la campana).',
  tutSkipAskYes: 'Sí, saltar',
  tutSkipAskNo: 'Seguir',
  tutDialogLabel: 'Tutorial',
  tutArrowLabel: 'El botón brillante es el que debes tocar',

  tutWelcomeTitle: '¡Bienvenido! 🐾',
  tutWelcomeText: '¡Esta es tu mascota! Completa tareas para ayudarla a crecer y cuídala por el camino.',
  tutWelcomeEgg: '¡Este es tu huevo! Completa tareas para ayudar a tu mascota a eclosionar y crecer feliz.',

  tutCareTitle: 'Hora de cuidarla',
  tutCareText: 'Alimentar, Jugar y Descansar mantienen a tu mascota feliz y sana. ¡Visítala todos los días!',
  tutCareEgg: 'Cuando tu huevo eclosione, cuidarás cuatro necesidades (Hambre, Limpieza, Felicidad y Energía) con Alimentar, Jugar y Descansar. ¡Aquí tienes un adelanto! Completar tareas es lo que lo ayuda a eclosionar.',

  tutHomeProgressTitle: 'Progreso de la mascota',
  tutHomeProgressText: '¡Toca esta pestaña para ver el progreso de tu mascota! Aquí puedes ver cuánto ha crecido tu mascota y cuántas tareas faltan para su próxima etapa de crecimiento.',

  tutHomeFeaturesTitle: 'Funciones de Inicio',
  tutHomeFeaturesText: '¡Toca esta pestaña para explorar las Funciones de Inicio! Aquí puedes acceder a funciones adicionales para tu mascota y personalizar tu experiencia.',

  tutTasksTabTitle: 'Tareas',
  tutTasksTabText: 'Toca Tareas para ver tu lista de pendientes.',

  tutTasksTitle: 'Tus tareas',
  tutTasksText: 'Aquí aparecen tus tareas del día. Marca el círculo de una tarea cuando la termines. ¡Cada tarea completada ayuda a crecer a tu mascota! (Usa + Añadir arriba para crear una nueva.)',
  tutTasksChild: 'Tu mamá o papá agrega tareas para ti. Cuando termines una, usa "¡Ya lo hice!" y ellos la revisarán.',

  // Fase 13g-2: la tarea de práctica de mentira (no se crea, envía ni cambia nada real)
  tutPracticeTitle: '¡Hora de practicar! ✏️',
  tutPracticeText: '¡Pruébalo aquí! Es solo de mentira. Marca la tarea de práctica. En la vida real, cada tarea terminada ayuda a crecer a tu mascota.',
  tutPracticeChild: '¡Pruébalo aquí! Es solo de mentira. Pulsa «¡Ya lo hice!». En la vida real, tu padre o madre revisa tus tareas y entonces tu mascota crece.',
  tutPracticeBadge: 'Solo de mentira',
  tutPracticeNote: 'Solo práctica. No cambia nada real y no se avisa a nadie.',
  tutPracticeTask: 'Práctica: Ordenar tu escritorio',
  tutPracticeCheckHint: 'Marca la tarea de práctica',
  tutPracticeCheckedHint: 'Tarea de práctica marcada',
  tutPracticeDone: '¡Buen trabajo! Terminaste la tarea de práctica. 🌟 ¡Las tareas de verdad ayudan a crecer a tu mascota!',
  tutPracticeIDidIt: '¡Ya lo hice!',
  tutPracticeWaiting: 'Esperando a mi padre o madre',
  tutPracticeWaitingNote: 'En la vida real, tu padre o madre lo vería y lo revisaría. Esta vez no se avisó a nadie.',
  tutPracticePretendYes: 'Haz como si tu padre o madre dijera que sí',
  tutPracticeApproved: '¡Aprobado! 🎉',
  tutPracticeApprovedNote: '¡Muy bien! En la vida real, tu mascota crece cuando tu padre o madre dice que sí.',
  tutPracticeAlready: 'Ya probaste la práctica. Puedes probarla otra vez si quieres.',
  tutPracticeSkip: 'Saltar práctica',
  tutPracticeNextHint: 'Prueba la tarea de práctica o sáltala.',

  tutRoomsTabTitle: 'Cuartos',
  tutRoomsTabText: 'Toca Cuartos para visitar los cuartos de tu mascota.',

  tutRoomsTitle: 'Cuartos',
  tutRoomsText: 'Cada cuarto tiene sus propias tareas y cosas divertidas por hacer. ¡Puedes visitar cualquier cuarto después del recorrido!',

  tutPlayTitle: 'Hora de jugar',
  tutPlayText: 'Toca Jugar para abrir los minijuegos.',
  tutPlayEgg: 'Cuando tu huevo eclosione, el botón Jugar abrirá los minijuegos. ¡Echemos un vistazo ahora!',

  tutGamesTitle: 'Minijuegos',
  tutGamesText: '¡Los juegos son una forma divertida de ganar fichas de patita! Juega cuando quieras. No hace falta jugar ahora.',
  tutGamesEgg: '¡Los juegos son una forma divertida de ganar fichas de patita! En Inicio, el botón Jugar los abre cuando tu huevo eclosiona. No hace falta jugar ahora.',

  tutShopTitle: 'Tienda',
  tutShopTabTitle: 'Tienda',
  tutShopTabText: 'Toca Tienda para ver lo que puedes conseguir para tu mascota.',
  tutShopText: 'La Tienda tiene accesorios, juguetes y artículos de cuidado para tu mascota. Las fichas de patita se usan aquí. ¡Vuelve y echa un vistazo cuando quieras!',

  tutStatsTabTitle: 'Estadísticas',
  tutStatsTabText: 'Toca Estadísticas para ver cómo vas.',

  tutStatsTitle: 'Tu progreso',
  tutStatsText: 'Mira cómo crece tu mascota y cómo van tus días.',

  // Texto del recorrido de Estadísticas (escrito en la Fase 13b; el recorrido lo usa desde la Fase 13f)
  tutLifetimeTitle: 'Estadísticas totales',
  tutLifetimeText: 'Mira todo lo que has hecho: tareas terminadas, fichas de patita ganadas y tus días seguidos. Cada cuadro se abre después del recorrido.',
  tutCategoryTitle: 'Completadas por categoría',
  tutCategoryText: 'Tus tareas terminadas se ordenan en Estudio, Ejercicio, Limpieza, Salud y Personal. Abre una categoría después del recorrido para verlas.',
  tutReflectTitle: 'Reflexiona',
  tutReflectText: 'Reflexiona es el lugar para mirar atrás en tus días. Aquí te esperan dos páginas.',

  tutAlertsTitle: 'Cuidado y alertas',
  tutAlertsText: 'La campana abre Cuidado y alertas, donde están tus recordatorios y los ajustes de cuidado de tu mascota. ¡Tócala!',

  tutReplayStepTitle: 'Repetir el tutorial',
  tutReplayStepText: '¿Quieres ver este recorrido otra vez? Vuelve a esta tarjeta cuando quieras. No cambia nada de tu mascota, tus tareas ni tus fichas de patita.',

  tutMoodTitle: 'Mi recorrido de ánimo',
  tutMoodText: 'Cada estado de ánimo que registras aparece aquí, para que mires cómo te has sentido. ¡Ábrelo cuando quieras después del recorrido!',

  tutYearTitle: 'Mi año en resumen',
  tutYearText: 'Mira hacia atrás todo tu año: un resumen de lo que registraste y terminaste. ¡Ábrelo cuando quieras después del recorrido!',

  // Fase 13g-3: la recompensa de inicio en el paso final (solo para quien completó la práctica y aún no la recogió)
  tutRewardButton: 'Recoger {n} Paw Tokens',
  tutRewardNote: '¡Un regalo de inicio por terminar la práctica!',
  tutRewardCollecting: 'Recogiendo…',
  tutRewardPaid: '¡Conseguiste {n} Paw Tokens! 🎉',
  tutRewardPaidNote: 'Ya están en tu monedero. ¡Completa tareas para ganar más!',
  tutRewardAlready: 'Ya recogiste tus Paw Tokens de inicio.',
  tutRewardFailed: 'No se pudieron recoger los tokens y no se añadió nada. Inténtalo de nuevo.',
  tutRewardRetry: 'Reintentar',

  tutDoneTitle: '¡Lo lograste! 🎉',
  tutDoneText: '¡Eso es todo el recorrido! Puedes repetirlo cuando quieras desde Cuidado y alertas (la campana).',

  tutReplayTitle: 'Repetir el tutorial',
  tutReplayBody: 'Haz de nuevo el recorrido amistoso por la app. No cambia nada de tu mascota, tus tareas ni tus fichas de patita.',
  tutReplayButton: 'Repetir tutorial',
};
