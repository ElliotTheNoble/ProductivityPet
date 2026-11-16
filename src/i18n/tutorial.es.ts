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
  tutArrowLabel: 'El botón brillante es el que debes tocar',

  tutWelcomeTitle: '¡Bienvenido! 🐾',
  tutWelcomeText: '¡Esta es tu mascota! Completa tareas para ayudarla a crecer y cuídala por el camino.',
  tutWelcomeEgg: '¡Este es tu huevo! Completa tareas para ayudarlo a eclosionar y convertirse en una mascota feliz.',

  tutCareTitle: 'Hora de cuidarla',
  tutCareText: 'Alimentar, Jugar y Descansar mantienen a tu mascota feliz y sana. ¡Visítala todos los días!',
  tutCareEgg: 'Alimentar, Jugar y Descansar aparecen cuando tu huevo eclosiona. ¡Completar tareas es lo que lo ayuda a eclosionar, así que sigue así!',

  tutTasksTabTitle: 'Tareas',
  tutTasksTabText: 'Toca Tareas para ver tu lista de pendientes.',

  tutTasksTitle: 'Tus tareas',
  tutTasksText: 'Agrega una tarea aquí y toca su círculo cuando la termines. ¡Cada tarea completada ayuda a crecer a tu mascota!',
  tutTasksChild: 'Tu mamá o papá agrega tareas para ti. Cuando termines una, toca "¡Ya lo hice!" y ellos la revisarán.',

  tutRoomsTabTitle: 'Cuartos',
  tutRoomsTabText: 'Toca Cuartos para visitar los cuartos de tu mascota.',

  tutRoomsTitle: 'Cuartos',
  tutRoomsText: 'Cada cuarto tiene sus propias tareas y cosas divertidas por hacer. ¡Toca uno cuando quieras para visitarlo!',

  tutPlayTitle: 'Hora de jugar',
  tutPlayText: 'Toca Jugar para abrir los minijuegos.',
  tutPlayEgg: 'Cuando tu huevo eclosione, el botón Jugar abrirá los minijuegos. ¡Echemos un vistazo ahora!',

  tutGamesTitle: 'Minijuegos',
  tutGamesText: '¡Los juegos son una forma divertida de ganar fichas de patita! Juega cuando quieras. No hace falta jugar ahora.',
  tutGamesEgg: '¡Los juegos son una forma divertida de ganar fichas de patita! En Inicio, el botón Jugar los abre cuando tu huevo eclosiona. No hace falta jugar ahora.',

  tutShopTitle: 'Tienda',
  tutShopText: 'Gasta fichas de patita en accesorios, juguetes y artículos de cuidado. Ahora no comprarás nada.',

  tutStatsTabTitle: 'Estadísticas',
  tutStatsTabText: 'Toca Estadísticas para ver cómo vas.',

  tutStatsTitle: 'Tu progreso',
  tutStatsText: 'Mira cómo crece tu mascota y cómo van tus días.',

  tutDoneTitle: '¡Lo lograste! 🎉',
  tutDoneText: '¡Eso es todo el recorrido! Puedes repetirlo cuando quieras desde Cuidado y alertas (la campana).',

  tutReplayTitle: 'Repetir el tutorial',
  tutReplayBody: 'Haz de nuevo el recorrido amistoso por la app. No cambia nada de tu mascota, tus tareas ni tus fichas de patita.',
  tutReplayButton: 'Repetir tutorial',
};
