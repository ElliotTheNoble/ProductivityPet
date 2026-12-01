import { useTutorialScrollReveal } from '@/hooks/use-tutorial-scroll-reveal';
import { tutorialTarget } from '@/utils/tutorial-targets';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';

import { HoverPressable as Pressable } from '@/components/hover-pressable';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ZoomBox } from '@/components/zoom-box';
import { LARGE_ZOOM, useLandscapeLayout } from '@/hooks/use-landscape-layout';

import { AssignedAllTasks } from '@/components/assigned-task-views';
import { UpcomingEventsCard } from '@/components/upcoming-events-card';
import { useAssignedTasks, useIsChildProfile } from '@/utils/assigned-tasks';
import { DayMood } from '@/components/day-mood';
import { TaskCalendar } from '@/components/task-calendar';
import { TaskEditModal, type TaskEditValues } from '@/components/task-edit-modal';
import { TaskIcon } from '@/components/task-icon';
import { TaskMenu, type TaskMenuItem } from '@/components/task-menu';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { tr, useT } from '@/i18n';
import { useUnfinishedWork } from '@/hooks/use-unfinished-work';
import { categoryLabel } from '@/utils/categorize-task';
import { getHolidayForDate, getHolidayIconForDate } from '@/utils/holidays';
import { cancelTaskNotification, ensureNotificationPermission, reminderResyncNeeded, syncTaskNotifications } from '@/utils/notifications';
import { getTaskRoom } from '@/utils/room-tasks';
import { TASK_ROOMS, TASK_ROOM_LABELS, type TaskRoom } from '@/utils/rooms';
import { canCreatePersonalTasksNow, useCanCreatePersonalTasks } from '@/utils/task-creation-policy';
import { getCachedTasks, persistCachedTasks } from '@/utils/task-storage';
import {
  createTask,
  editItemDetails,
  excludeDateFromTask,
  formatFullDate,
  getTasksForDate,
  isOccurrenceCompleted,
  reminderOffsetLabel,
  sortByImportantFirst,
  stopRepeatingFrom,
  todayISO,
  toggleTaskOccurrence,
  type ReminderOffsetMinutes,
  type RepeatRule,
  type Task,
  type TaskKind,
} from '@/utils/tasks';

// Tasks storage (read/write) goes through @/utils/task-storage, which caches
// the parsed list in memory — both screens still hydrate independently on
// mount, but only the first read this session actually hits AsyncStorage.
// Since Expo Router unmounts the previous screen on navigation, only one of
// Home/Tasks is ever mounted at a time, so this never causes a conflicting
// write.

// Below this width, the calendar and the selected day's list stack instead
// of sitting side by side.
const WIDE_LAYOUT_BREAKPOINT = 700;
const WIDE_MAX_WIDTH = 1100;


type RepeatOption = 'none' | 'daily' | 'weekly';

type ReminderOption =
  | 'none'
  | 'at-time'
  | '10-before'
  | '30-before'
  | '60-before'
  | '1-day-before'
  | '1-week-before';

const REMINDER_UI_OPTIONS: ReminderOption[] = ['none', 'at-time', '10-before', '30-before', '60-before'];

// Birthdays get two extra, longer-lead-time options on top of the usual
// four — Task/Appointment only ever see REMINDER_UI_OPTIONS.
const BIRTHDAY_REMINDER_UI_OPTIONS: ReminderOption[] = [...REMINDER_UI_OPTIONS, '1-day-before', '1-week-before'];

function reminderOptionToMinutes(option: ReminderOption): ReminderOffsetMinutes | undefined {
  switch (option) {
    case 'at-time':
      return 0;
    case '10-before':
      return 10;
    case '30-before':
      return 30;
    case '60-before':
      return 60;
    case '1-day-before':
      return 1440;
    case '1-week-before':
      return 10080;
    default:
      return undefined;
  }
}

function reminderOptionLabel(option: ReminderOption): string {
  if (option === 'none') return tr('reminderNone');
  return reminderOffsetLabel(reminderOptionToMinutes(option) as ReminderOffsetMinutes);
}

const KIND_OPTIONS: TaskKind[] = ['task', 'event', 'birthday'];

function kindLabel(kind: TaskKind): string {
  switch (kind) {
    case 'task':
      return tr('kindTask');
    case 'event':
      return tr('kindAppointment');
    case 'birthday':
      return tr('kindBirthday');
  }
}

export default function TasksScreen() {
  const { t, tl, lang } = useT();
  const WEEKDAY_TOGGLE_LABELS = tl('weekdaysNarrow');
  const theme = useTheme();
  const { width } = useWindowDimensions();
  // Large desktop window (web): the whole screen is magnified, and its width cap grows by the same factor so it also uses more of the screen.
  const { large } = useLandscapeLayout();
  const isWideLayout = width >= WIDE_LAYOUT_BREAKPOINT;

  const [tasks, setTasks] = useState<Task[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [selectedDate, setSelectedDate] = useState(todayISO());

  const [isAdding, setIsAdding] = useState(false);
  // A child (by default) cannot create tasks of their own: no Add button here, and handleAdd and the save refuse as well.
  const canCreate = useCanCreatePersonalTasks();
  const [draftText, setDraftText] = useState('');
  // A task being written (text typed, not yet added) is unfinished.
  useUnfinishedWork('task-draft', isAdding && draftText.trim().length > 0);
  const [draftKind, setDraftKind] = useState<TaskKind>('task');
  const [draftTime, setDraftTime] = useState('');
  const [draftRepeat, setDraftRepeat] = useState<RepeatOption>('none');
  const [draftWeeklyDays, setDraftWeeklyDays] = useState<Set<number>>(new Set());
  const [draftReminder, setDraftReminder] = useState<ReminderOption>('none');
  // null = Unassigned (the default) — a brand new task always gets an
  // explicit room decision, never the "legacy, please infer" undefined
  // state (see createTask's room param in @/utils/tasks.ts).
  const [draftRoom, setDraftRoom] = useState<TaskRoom | null>(null);

  const [editingItem, setEditingItem] = useState<Task | null>(null);

  // Set right before hydration finishes so the save/sync effect below can
  // tell "tasks just got set FROM storage" apart from "tasks changed for a
  // real reason" — both look identical as a [tasks, isHydrated] dependency
  // change, but only the latter should trigger a save + notification sync.
  const skipNextSyncRef = useRef(false);
  // The page's scroller, so Home's "Check your Tasks tab!" can bring "Tasks from my parent" into view.
  const scrollRef = useRef<ScrollView>(null);
  const tutorialScroll = useTutorialScrollReveal('tasks-list', scrollRef);
  // A child's screen is simpler: one "Today's Tasks" list (the parent's tasks and their own together) and no empty Appointments / Birthdays
  // sections. Main and anyone else see the screen as it always was.
  const isChild = useIsChildProfile();
  const hasAssigned = useAssignedTasks().length > 0;

  // Loads the same tasks Home saves, via the shared in-memory cache (see
  // @/utils/task-storage) instead of a fresh AsyncStorage read — only the
  // very first call this session actually hits AsyncStorage; navigating
  // back to Tasks afterward resolves from memory. Applies the same
  // legacy-data repair (normalizeTask, inside getCachedTasks) so a task
  // added before this feature existed still shows up under today rather
  // than vanishing.
  useEffect(() => {
    let cancelled = false;
    getCachedTasks()
      .then((cached) => {
        if (cancelled) return;
        setTasks(cached);
      })
      .finally(() => {
        if (!cancelled) {
          // The save/sync effect below is about to run once purely because
          // isHydrated just flipped true, with the exact tasks that were
          // just read from storage — not a real change, so it shouldn't
          // re-save or re-sync notifications.
          skipNextSyncRef.current = true;
          setIsHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // persistCachedTasks writes to AsyncStorage exactly as before and keeps
  // the shared cache in sync in the same step. Also reconciles reminder
  // notifications against the current tasks (see syncTaskNotifications) —
  // this only ever touches scheduling bookkeeping fields, never anything
  // that drives history or pet progress. Skipping setTasks when nothing
  // changed avoids re-triggering this same effect. skipNextSyncRef
  // additionally skips the one run that fires just from hydration
  // completing (see above) — every other change to tasks (adding, editing,
  // toggling, etc.) still saves and syncs normally.
  useEffect(() => {
    if (!isHydrated) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      // Nothing changed, so nothing is re-saved. The one exception: if a profile swap has cancelled the phone's reminders since
      // the last pass, they are scheduled again now (see syncTaskNotifications); the tasks are only re-saved if that changed them.
      if (!reminderResyncNeeded()) return;
      syncTaskNotifications(tasks)
        .then((updated) => {
          if (updated !== tasks) setTasks(updated);
        })
        .catch(() => {});
      return;
    }
    persistCachedTasks(tasks);
    syncTaskNotifications(tasks)
      .then((updated) => {
        if (updated !== tasks) setTasks(updated);
      })
      .catch(() => {});
  }, [tasks, isHydrated, lang]);

  function resetDraft() {
    setDraftText('');
    setDraftKind('task');
    setDraftTime('');
    setDraftRepeat('none');
    setDraftWeeklyDays(new Set());
    setDraftReminder('none');
    setDraftRoom(null);
    setIsAdding(false);
  }

  // Requests notification permission only at the moment the user actually
  // picks a reminder — never on app launch or just by opening the form. If
  // permission is denied, the selection simply doesn't change (stays at
  // whatever it was), so no reminder gets saved.
  async function selectDraftReminder(option: ReminderOption) {
    if (option !== 'none') {
      const granted = await ensureNotificationPermission();
      if (!granted) return;
    }
    setDraftReminder(option);
  }

  function toggleWeeklyDay(day: number) {
    setDraftWeeklyDays((prev) => {
      const next = new Set(prev);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  function handleAdd() {
    if (!canCreatePersonalTasksNow()) return; // not just a hidden button: this handler refuses too
    const text = draftText.trim();
    if (!text) return;

    let repeat: RepeatRule | undefined;
    if (draftKind === 'task') {
      if (draftRepeat === 'daily') {
        repeat = { kind: 'daily' };
      } else if (draftRepeat === 'weekly' && draftWeeklyDays.size > 0) {
        repeat = { kind: 'weekly', days: Array.from(draftWeeklyDays).sort() };
      }
    }

    const newTask = createTask({
      text,
      kind: draftKind,
      date: selectedDate,
      time: draftTime.trim() || undefined,
      repeat,
      reminderMinutesBefore: reminderOptionToMinutes(draftReminder),
      room: draftKind === 'task' ? draftRoom : null,
    });
    setTasks((prev) => [...prev, newTask]);
    resetDraft();
  }

  function handleToggle(id: string) {
    setTasks((prev) => toggleTaskOccurrence(prev, id, selectedDate));
  }

  // Same Important toggle as Home — both screens hydrate the same
  // AsyncStorage-backed task list, so this stays saved and shows
  // consistently on both.
  function toggleImportant(id: string) {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, important: !task.important } : task))
    );
  }

  // Full delete — only ever used for one-time tasks and appointments, since
  // neither has recurring history that needs protecting. Cancels any
  // scheduled reminder first: once the record is filtered out,
  // syncTaskNotifications has nothing left to reconcile it against.
  function handleDelete(id: string) {
    const target = tasks.find((task) => task.id === id);
    if (target) cancelTaskNotification(target).catch(() => {});
    setTasks((prev) => prev.filter((task) => task.id !== id));
  }

  // For a repeating task: everything before `selectedDate` (including past
  // completions) is left untouched; `selectedDate` and every later date
  // stop occurring.
  function handleStopRepeating(id: string) {
    setTasks((prev) => stopRepeatingFrom(prev, id, selectedDate));
  }

  // For a repeating task: removes just this one occurrence, leaving the
  // rest of the series (past and future) and all completion history alone.
  function handleRemoveThisDay(id: string) {
    setTasks((prev) => excludeDateFromTask(prev, id, selectedDate));
  }

  // Updates the existing record in place (editItemDetails only ever touches
  // name/kind/date/time/repeat/reminder) — completed, completedDates,
  // repeatUntil, excludedDates, and important all carry through untouched,
  // so editing (including changing its type, e.g. Task -> Appointment)
  // can't disturb history or pet progress. Birthday's yearly repeat is
  // enforced by editItemDetails itself, not here.
  function handleSaveEdit(id: string, values: TaskEditValues) {
    setTasks((prev) =>
      editItemDetails(prev, id, {
        text: values.text,
        kind: values.kind,
        date: values.date,
        time: values.time,
        repeat: values.repeat,
        reminderMinutesBefore: values.reminderMinutesBefore,
        // Only forwarded when the modal's own Room picker was actually
        // touched (see TaskEditModal's handleSave) — editItemDetails
        // leaves a task's existing room field completely alone otherwise,
        // which is what keeps a legacy task's inferred room from being
        // silently pinned just because something else was edited.
        ...('room' in values ? { room: values.room } : {}),
      })
    );
  }

  // Same three-dot menu component Home uses, so behavior is identical
  // rather than two separately-implemented look-alikes. A repeating task
  // gets both of the history-safe controls (Stop Repeating, Remove Just
  // This Day) instead of a single destructive delete.
  function buildMenuItems(task: Task): TaskMenuItem[] {
    const importantItem: TaskMenuItem = {
      key: 'important',
      label: task.important ? t('menuImportantOn') : t('menuImportantOff'),
      onPress: () => toggleImportant(task.id),
    };
    const editItem: TaskMenuItem = {
      key: 'edit',
      label: t('menuEditTask'),
      onPress: () => setEditingItem(task),
    };

    if (task.repeat) {
      return [
        importantItem,
        editItem,
        {
          key: 'stop-repeating',
          label: t('menuStopRepeating'),
          onPress: () => handleStopRepeating(task.id),
          destructive: true,
        },
        {
          key: 'remove-day',
          label: t('menuRemoveDay'),
          onPress: () => handleRemoveThisDay(task.id),
          destructive: true,
        },
      ];
    }

    return [
      importantItem,
      editItem,
      {
        key: 'delete',
        label: t('menuDeleteTask'),
        onPress: () => handleDelete(task.id),
        destructive: true,
      },
    ];
  }

  // Shared menu shape for both appointments and birthdays: no Important
  // toggle (only tasks have one). A birthday always has repeat set (forced
  // to yearly), so it always gets the same history-safe Stop Repeating /
  // Remove Just This Day pair an appointment gets if it happens to repeat;
  // a one-time appointment just gets Delete.
  function buildNonTaskMenuItems(item: Task): TaskMenuItem[] {
    const editItem: TaskMenuItem = {
      key: 'edit',
      label: item.kind === 'birthday' ? t('menuEditBirthday') : t('menuEditAppointment'),
      onPress: () => setEditingItem(item),
    };

    if (item.repeat) {
      return [
        editItem,
        {
          key: 'stop-repeating',
          label: t('menuStopRepeating'),
          onPress: () => handleStopRepeating(item.id),
          destructive: true,
        },
        {
          key: 'remove-day',
          label: t('menuRemoveDay'),
          onPress: () => handleRemoveThisDay(item.id),
          destructive: true,
        },
      ];
    }

    return [
      editItem,
      {
        key: 'delete',
        label: item.kind === 'birthday' ? t('menuDeleteBirthday') : t('menuDeleteAppointment'),
        onPress: () => handleDelete(item.id),
        destructive: true,
      },
    ];
  }

  const dayItems = getTasksForDate(tasks, selectedDate);
  const dayTasks = sortByImportantFirst(dayItems.filter((task) => task.kind === 'task'));
  const dayEvents = dayItems.filter((task) => task.kind === 'event');
  const dayBirthdays = dayItems.filter((task) => task.kind === 'birthday');
  // Read-only system data — entirely separate from the user's saved tasks;
  // never created, edited, or deleted through this screen's task editor.
  const dayHoliday = getHolidayForDate(selectedDate);
  const holidayIcon = getHolidayIconForDate(selectedDate);

  const selectedDateLabel = formatFullDate(selectedDate);

  const calendar = (
    <TaskCalendar tasks={tasks} selectedDate={selectedDate} onSelectDate={setSelectedDate} smartLegend={isChild} />
  );

  const dayPanel = (
    <ThemedView type="backgroundElementOverlay" style={styles.dayCard}>
      <View style={styles.dayHeaderRow}>
        <ThemedText style={styles.dayTitle}>{selectedDateLabel}</ThemedText>
        {canCreate ? (
          <Pressable
            onPress={() => setIsAdding((prev) => !prev)}
            style={({ pressed }) => pressed && styles.pressed}>
            <ThemedView type="accent" style={styles.addButton}>
              <ThemedText type="smallBold" style={styles.addButtonText}>
                {t('addButton')}
              </ThemedText>
            </ThemedView>
          </Pressable>
        ) : null}
      </View>

      {dayHoliday ? (
        <View style={[styles.holidayBanner, { backgroundColor: theme.sky }]}>
          <View style={styles.holidayRow}>
            {holidayIcon ? <MaterialCommunityIcons name={holidayIcon} size={18} color="#2E4A57" testID="holiday-icon" accessibilityElementsHidden importantForAccessibility="no" /> : null}
            <ThemedText type="smallBold" style={styles.holidayText}>
              {dayHoliday.name}
            </ThemedText>
          </View>
        </View>
      ) : null}

      {/* The player's own mood for the selected day (today or a past day; nothing for a future day). */}
      <DayMood dateISO={selectedDate} />

      {isAdding && canCreate ? (
        <View style={styles.form}>
          <View style={styles.pillRow}>
            {KIND_OPTIONS.map((kind) => (
              <Pressable
                key={kind}
                onPress={() => setDraftKind(kind)}
                style={({ pressed }) => pressed && styles.pressed}>
                <View
                  style={[
                    styles.pill,
                    { backgroundColor: draftKind === kind ? theme.purple : theme.background },
                  ]}>
                  <ThemedText type="smallBold" style={draftKind === kind ? styles.pillTextActive : undefined}>
                    {kindLabel(kind)}
                  </ThemedText>
                </View>
              </Pressable>
            ))}
          </View>

          <TextInput
            autoFocus
            style={[
              styles.input,
              { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background },
            ]}
            placeholder={
              draftKind === 'task'
                ? t('placeholderTask')
                : draftKind === 'event'
                  ? t('placeholderAppointment')
                  : t('placeholderBirthday')
            }
            placeholderTextColor={theme.textSecondary}
            value={draftText}
            onChangeText={setDraftText}
            onSubmitEditing={handleAdd}
            returnKeyType="done"
          />

          <TextInput
            style={[
              styles.input,
              { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background },
            ]}
            placeholder={t('placeholderTime')}
            placeholderTextColor={theme.textSecondary}
            value={draftTime}
            onChangeText={setDraftTime}
            onSubmitEditing={handleAdd}
            returnKeyType="done"
          />

          {draftTime.trim() ? (
            <View style={styles.repeatSection}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('reminderLabel')}
              </ThemedText>
              <View style={styles.pillRow}>
                {(draftKind === 'birthday' ? BIRTHDAY_REMINDER_UI_OPTIONS : REMINDER_UI_OPTIONS).map((option) => (
                  <Pressable
                    key={option}
                    onPress={() => selectDraftReminder(option)}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <View
                      style={[
                        styles.pill,
                        { backgroundColor: draftReminder === option ? theme.purple : theme.background },
                      ]}>
                      <ThemedText
                        type="small"
                        style={draftReminder === option ? styles.pillTextActive : undefined}>
                        {reminderOptionLabel(option)}
                      </ThemedText>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {draftKind === 'birthday' ? (
            <ThemedText type="small" themeColor="textSecondary">
              {t('birthdayRepeats')}
            </ThemedText>
          ) : null}

          {draftKind === 'task' ? (
            <View style={styles.repeatSection}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('repeatLabel')}
              </ThemedText>
              <View style={styles.pillRow}>
                {(['none', 'daily', 'weekly'] as RepeatOption[]).map((option) => (
                  <Pressable
                    key={option}
                    onPress={() => setDraftRepeat(option)}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <View
                      style={[
                        styles.pill,
                        { backgroundColor: draftRepeat === option ? theme.purple : theme.background },
                      ]}>
                      <ThemedText
                        type="small"
                        style={draftRepeat === option ? styles.pillTextActive : undefined}>
                        {option === 'none' ? t('repeatOnce') : option === 'daily' ? t('repeatDaily') : t('repeatWeekly')}
                      </ThemedText>
                    </View>
                  </Pressable>
                ))}
              </View>

              {draftRepeat === 'weekly' ? (
                <View style={styles.pillRow}>
                  {WEEKDAY_TOGGLE_LABELS.map((label, day) => {
                    const isActive = draftWeeklyDays.has(day);
                    return (
                      <Pressable
                        key={day}
                        onPress={() => toggleWeeklyDay(day)}
                        style={({ pressed }) => pressed && styles.pressed}>
                        <View
                          style={[
                            styles.weekdayToggle,
                            { backgroundColor: isActive ? theme.purple : theme.background },
                          ]}>
                          <ThemedText type="small" style={isActive ? styles.pillTextActive : undefined}>
                            {label}
                          </ThemedText>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}

          {draftKind === 'task' ? (
            <View style={styles.repeatSection}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('assignToRoom')}
              </ThemedText>
              <View style={styles.pillRow}>
                <Pressable onPress={() => setDraftRoom(null)} style={({ pressed }) => pressed && styles.pressed}>
                  <View
                    style={[
                      styles.pill,
                      { backgroundColor: draftRoom === null ? theme.purple : theme.background },
                    ]}>
                    <ThemedText type="small" style={draftRoom === null ? styles.pillTextActive : undefined}>
                      {t('unassigned')}
                    </ThemedText>
                  </View>
                </Pressable>
                {TASK_ROOMS.map((option) => (
                  <Pressable
                    key={option}
                    onPress={() => setDraftRoom(option)}
                    style={({ pressed }) => pressed && styles.pressed}>
                    <View
                      style={[
                        styles.pill,
                        { backgroundColor: draftRoom === option ? theme.purple : theme.background },
                      ]}>
                      <ThemedText type="small" style={draftRoom === option ? styles.pillTextActive : undefined}>
                        {TASK_ROOM_LABELS[option]}
                      </ThemedText>
                    </View>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.formButtonRow}>
            <Pressable onPress={handleAdd} style={({ pressed }) => pressed && styles.pressed}>
              <ThemedView type="accent" style={styles.saveButton}>
                <ThemedText type="smallBold" style={styles.addButtonText}>
                  {t('save')}
                </ThemedText>
              </ThemedView>
            </Pressable>
            <Pressable onPress={resetDraft} style={({ pressed }) => pressed && styles.pressed}>
              <View style={[styles.cancelButton, { backgroundColor: theme.background }]}>
                <ThemedText type="smallBold">{t('cancel')}</ThemedText>
              </View>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Family Mode, a child: the appointments and birthdays a parent shared (nothing when there are none). Not tasks: nothing to finish. */}
      <UpcomingEventsCard />

      {/* The tutorial lights up this whole list (heading, assigned tasks and the task rows, or the empty message) and scrolls it into view first. */}
      <View ref={tutorialTarget('tasks-list')} collapsable={false} style={styles.section}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {isChild && selectedDate === todayISO() ? t('todaysTasks') : t('sectionTasks')}
        </ThemedText>
        {/* The tasks a parent assigned to this child (nothing unless family mode is on and a child is playing), above the child's own tasks
            in the same list. */}
        <AssignedAllTasks scrollRef={scrollRef} embedded />
        {dayTasks.length === 0 ? (hasAssigned ? null : (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
            {t('emptyTasksDay')}
          </ThemedText>
        )) : (
          dayTasks.map((task) => {
            const completed = isOccurrenceCompleted(task, selectedDate);
            return (
              <View key={task.id} style={styles.row}>
                <Pressable
                  onPress={() => handleToggle(task.id)}
                  style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
                  <View
                    style={[
                      styles.checkbox,
                      { borderColor: theme.backgroundSelected },
                      completed && { backgroundColor: theme.mint, borderColor: theme.mint },
                    ]}>
                    {completed ? <ThemedText style={styles.checkmark}>✓</ThemedText> : null}
                  </View>
                  <TaskIcon category={task.category} />
                  <View style={styles.rowTextGroup}>
                    <ThemedText
                      style={completed ? styles.completedText : undefined}
                      themeColor={completed ? 'textSecondary' : 'text'}>
                      {task.text}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {categoryLabel(task.category)}
                      {task.repeat ? ` · ${task.repeat.kind === 'daily' ? t('repeatDaily') : t('repeatWeekly')}` : ''}
                      {task.time ? ` · ${task.time}` : ''}
                    </ThemedText>
                  </View>
                </Pressable>

                {task.important ? <ThemedText style={styles.importantStar}>⭐</ThemedText> : null}

                <TaskMenu items={buildMenuItems(task)} />
              </View>
            );
          })
        )}
      </View>

      {isChild && dayEvents.length === 0 ? null : (
      <View style={styles.section}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {t('sectionAppointments')}
        </ThemedText>
        {dayEvents.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
            {t('emptyAppointmentsDay')}
          </ThemedText>
        ) : (
          dayEvents.map((event) => {
            const completed = isOccurrenceCompleted(event, selectedDate);
            return (
              <View key={event.id} style={styles.row}>
                <Pressable
                  onPress={() => handleToggle(event.id)}
                  style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
                  <View
                    style={[
                      styles.checkbox,
                      { borderColor: theme.backgroundSelected },
                      completed && { backgroundColor: theme.mint, borderColor: theme.mint },
                    ]}>
                    {completed ? <ThemedText style={styles.checkmark}>✓</ThemedText> : null}
                  </View>
                  <TaskIcon category={event.category} />
                  <View style={styles.rowTextGroup}>
                    <ThemedText
                      style={completed ? styles.completedText : undefined}
                      themeColor={completed ? 'textSecondary' : 'text'}>
                      {event.text}
                    </ThemedText>
                    {event.time ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        {event.time}
                      </ThemedText>
                    ) : null}
                  </View>
                </Pressable>
                <TaskMenu items={buildNonTaskMenuItems(event)} />
              </View>
            );
          })
        )}
      </View>

      )}

      {isChild && dayBirthdays.length === 0 ? null : (
      <View style={styles.section}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {t('sectionBirthdays')}
        </ThemedText>
        {dayBirthdays.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
            {t('emptyBirthdaysDay')}
          </ThemedText>
        ) : (
          dayBirthdays.map((birthday) => (
            <View key={birthday.id} style={styles.row}>
              <View style={styles.rowMain}>
                <ThemedText style={styles.cakeIcon}>🎂</ThemedText>
                <View style={styles.rowTextGroup}>
                  <ThemedText>{birthday.text}</ThemedText>
                  {birthday.time ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {birthday.time}
                    </ThemedText>
                  ) : null}
                </View>
              </View>
              <TaskMenu items={buildNonTaskMenuItems(birthday)} />
            </View>
          ))
        )}
      </View>
      )}
    </ThemedView>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={[styles.safeArea, { maxWidth: (isWideLayout ? WIDE_MAX_WIDTH : MaxContentWidth) * (large ? LARGE_ZOOM.tasks : 1) }]}>
        <ZoomBox enabled={large} factor={LARGE_ZOOM.tasks}>
        <ScrollView
          ref={scrollRef}
          {...tutorialScroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          {isChild ? null : (
            <View style={styles.introBackdrop}>
              <ThemedText type="small" themeColor="textSecondary" style={styles.intro}>
                {t('tasksIntro')}
              </ThemedText>
            </View>
          )}

          {isWideLayout ? (
            <View style={styles.wideRow}>
              <View style={styles.wideCalendarCol}>{calendar}</View>
              <View style={styles.wideDayCol}>{dayPanel}</View>
            </View>
          ) : (
            <>
              {calendar}
              {dayPanel}
            </>
          )}
        </ScrollView>
        </ZoomBox>
      </SafeAreaView>

      {editingItem ? (
        <TaskEditModal
          key={editingItem.id}
          kind={editingItem.kind}
          initialText={editingItem.text}
          initialDate={editingItem.date}
          initialTime={editingItem.time}
          initialRepeat={editingItem.repeat}
          initialReminderMinutes={editingItem.reminderMinutesBefore}
          initialRoom={editingItem.room}
          inferredRoom={getTaskRoom(editingItem)}
          onSave={(values) => {
            handleSaveEdit(editingItem.id, values);
            setEditingItem(null);
          }}
          onCancel={() => setEditingItem(null)}
        />
      ) : null}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  // The Task_Background.png image renders once in src/app/_layout.tsx
  // (behind the header too, on this route), not here — this container stays
  // transparent so that shows through instead of the usual opaque fill.
  container: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  safeArea: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  // Small, subtle translucent cream backdrop — same idea as the header's
  // logo bubble — just large enough to fit the sentence, not a full card.
  introBackdrop: {
    alignSelf: 'center',
    maxWidth: '92%',
    backgroundColor: 'rgba(252, 243, 233, 0.78)',
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  intro: {
    textAlign: 'center',
  },
  wideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.four,
  },
  wideCalendarCol: {
    flexGrow: 2,
    flexBasis: 0,
    minWidth: 320,
  },
  wideDayCol: {
    flexGrow: 3,
    flexBasis: 0,
    minWidth: 340,
    gap: Spacing.three,
  },
  dayCard: {
    width: '100%',
    borderRadius: Spacing.four,
    padding: Spacing.three,
    gap: Spacing.three,
    marginTop: Spacing.three,
  },
  dayHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  // Read-only, system-generated — styled as a solid pastel banner (rather
  // than the translucent card style used elsewhere) so it visually stands
  // apart from the user's own Tasks/Appointments/Birthdays below.
  holidayBanner: {
    alignSelf: 'flex-start',
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  holidayRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  holidayText: {
    color: '#2E4A57',
  },
  dayTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    flexShrink: 1,
  },
  addButton: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  addButtonText: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.7,
  },
  form: {
    gap: Spacing.two,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  pill: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  weekdayToggle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // At least 44px tall (a comfortable touch target).
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  repeatSection: {
    gap: Spacing.one,
  },
  formButtonRow: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  saveButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  cancelButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
  },
  section: {
    gap: Spacing.one,
  },
  emptyText: {
    paddingVertical: Spacing.one,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    flex: 1,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  rowTextGroup: {
    flex: 1,
    gap: 2,
  },
  completedText: {
    textDecorationLine: 'line-through',
  },
  importantStar: {
    fontSize: 15,
  },
  cakeIcon: {
    fontSize: 22,
    width: 28,
    textAlign: 'center',
  },
});
