import { useEffect, useRef, useState, type ReactNode } from 'react';

import { useUnfinishedWork } from '@/hooks/use-unfinished-work';
import { ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';

import { HoverPressable as Pressable } from '@/components/hover-pressable';

import { TaskIcon } from '@/components/task-icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { ZoomBox } from '@/components/zoom-box';
import { LARGE_ZOOM, useLandscapeLayout } from '@/hooks/use-landscape-layout';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/i18n';
import { roomShortName, roomTasksTitle } from '@/utils/rooms';
import type { DisplayTask } from '@/utils/tasks';

// Same breakpoint Home uses for its own two-column vs. stacked layout
// (see WIDE_LAYOUT_BREAKPOINT in src/app/index.tsx) — reused here so this
// panel's "docked vs. collapsible" switch lines up with the rest of the
// app's own desktop/mobile boundary.
const WIDE_PANEL_BREAKPOINT = 700;
// A phone turned sideways is wide but short: it gets the collapsible panel too, so the panel never fills the little height there is.
const COMPACT_HEIGHT = 480;
// The room's top row: "Back to Rooms" at the upper left, this panel at the upper right (see room-detail-screen.tsx). A narrow portrait screen
// has no room for both side by side once the panel is open, so the open panel sits just below this row instead.
export const ROOM_TOP_GAP = Spacing.two;
export const ROOM_BACK_ROW_HEIGHT = 44;

type RoomTaskPanelProps = {
  // Display name matching RoomInfo.name — 'Study Room', 'Gym', etc. — used
  // only for the "<Room> Tasks" header text.
  // The room's slug ('study-room', 'gym', ...), not a display name: the heading is looked up per language.
  roomName: string;
  // Already filtered to just this room's own tasks and sorted
  // important-first by the caller (see getRoomTasks in
  // @/utils/room-tasks.ts and room-detail-screen.tsx) — this component
  // doesn't know or care how that filtering works, it only renders what
  // it's given.
  tasks: DisplayTask[];
  onToggleTask: (id: string) => void;
  onAddTask: (text: string) => void;
  // Which screen edge this panel docks to. Defaults to 'right' — every
  // room except Kitchen. Kitchen passes 'left' (see room-detail-screen.tsx)
  // because Kitty's own position there has moved progressively further
  // right over several rounds of tuning, close enough to the right-docked
  // panel that the panel needed to move to the opposite side instead.
  side?: 'left' | 'right';
  // Tasks a parent assigned for this room (shown above the child's own list), and how many are waiting for the child. Both optional: a
  // room with none looks exactly as before.
  assignedSection?: ReactNode;
  assignedCount?: number; // assigned tasks here that still need the child (To do or Try again): counted in the heading and pill
  // Whether ANY task a parent assigned is listed in this room (waiting ones included). With some, the room is not empty, whatever the child's own list says.
  hasAssigned?: boolean;
  // Whether the profile may create its own tasks (default yes). False hides the add field and button; the screen's handler refuses as well.
  canAdd?: boolean;
  // A new value each time Home's guide sends the child here: the panel opens and scrolls to the top, where the assigned tasks are.
  focusToken?: string;
  // The height of the room's safe area (below the header, clear of the status and navigation bars), so the open panel never grows past it.
  availableHeight?: number;
};

// A pastel task panel for a Room detail page — shows only that room's own
// tasks and lets them be completed or added without leaving the room. All
// actual task data work (loading, filtering, toggling, persisting, reward
// reconciliation) happens in the caller (room-detail-screen.tsx); this
// component is purely presentational plus its own tiny bit of local UI
// state (the add-task draft text, and whether it's expanded on a narrow
// screen).
//
// Desktop (width >= WIDE_PANEL_BREAKPOINT): docked to the right edge, full
// height, always expanded — the room (and Kitty) stay visible to its
// left/center. Mobile/narrow: starts collapsed to a small pill in the
// bottom-right so it never covers Kitty or the room by default; tapping it
// expands into a bottom-anchored panel with its own scrollable list and a
// way to collapse it again — sized and positioned to stay clear of the
// Back to Rooms button in the bottom-left (see room-detail-screen.tsx).
export function RoomTaskPanel({ roomName, tasks, onToggleTask, onAddTask, side = 'right', assignedSection, assignedCount = 0, hasAssigned = false, canAdd = true, focusToken, availableHeight }: RoomTaskPanelProps) {
  const { t } = useT();
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const isWide = width >= WIDE_PANEL_BREAKPOINT && height >= COMPACT_HEIGHT;
  // Large desktop window: the whole panel (text, input, button, rows, checkboxes) is magnified by one factor and made that much wider; the list's height
  // cap is divided by the same factor (it is measured inside the magnified box).
  const { large } = useLandscapeLayout();
  const zoomFactor = large ? LARGE_ZOOM.roomPanel : 1;
  // A phone held sideways (short landscape): the collapsed button and the opened panel are bigger, so children can read them.
  const { compact, insets } = useLandscapeLayout();
  const phoneLandscape = compact && width > height && width >= 600;
  const isNarrow = width < WIDE_PANEL_BREAKPOINT;
  // Landscape (wider than tall) with the collapsible panel: it sits at the lower right, above the navigation bar, with Back to Rooms at the
  // lower left. Portrait keeps the upper right (see room-detail-screen.tsx).
  // The task control is ALWAYS at the top now (it used to drop to the lower right in landscape): Back to Rooms keeps the lower-left corner there.
  const atBottom = false;
  const [isExpanded, setIsExpanded] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  // Opened from Home's guide: open the panel (when it is the collapsible kind) and show its top, where the assigned tasks are.
  useEffect(() => {
    if (!focusToken) return;
    setIsExpanded(true);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [focusToken]);
  // The open panel's top edge, and the most height it may take: what is left of the safe area below that edge, so it scrolls instead of
  // running under the navigation bar or off the screen, in portrait and landscape alike.
  const openTop = atBottom ? ROOM_TOP_GAP : isNarrow && !isWide ? ROOM_TOP_GAP + ROOM_BACK_ROW_HEIGHT + Spacing.one : ROOM_TOP_GAP;
  const room = availableHeight ?? height;
  const panelMax = Math.max(160, room - openTop - Spacing.two);
  const listMax = Math.max(100, panelMax - 140) / zoomFactor;
  const [draftText, setDraftText] = useState('');
  useUnfinishedWork('task-draft', draftText.trim().length > 0);
  const isLeft = side === 'left';

  const completedCount = tasks.filter((task) => task.completed).length;
  const totalCount = tasks.length;
  // The counter in the heading and on the pill is ONE number: how many tasks still need the child. That is the room's own tasks that are not
  // done yet, plus the assigned tasks that are To do or Try again (the caller passes only those). A task waiting for the parent, or approved,
  // is not counted; a waiting one stays in the list below with its Undo button.
  const needAttention = totalCount - completedCount + assignedCount;
  const progressPercent = totalCount === 0 ? 0 : Math.round((completedCount / totalCount) * 100);
  const allDone = totalCount > 0 && completedCount === totalCount;

  function handleAdd() {
    if (!canAdd) return;
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onAddTask(trimmed);
    setDraftText('');
  }

  const panelBody = (
    <>
      <View style={styles.headerRow}>
        <ThemedText type="smallBold">{roomTasksTitle(roomName)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {needAttention}
        </ThemedText>
      </View>

      <View style={[styles.progressTrack, { backgroundColor: theme.backgroundSelected }]}>
        <View style={{ flex: progressPercent, backgroundColor: theme.mint }} />
        <View style={{ flex: 100 - progressPercent }} />
      </View>

      <ScrollView ref={scrollRef} style={[styles.list, { maxHeight: listMax }]} showsVerticalScrollIndicator={false} nestedScrollEnabled testID="room-panel-scroll">
        {assignedSection}
        {/* "No tasks yet! Let's add one!" invites the person to ADD a task, so it is only for someone who can (never a child, who plays with the tasks
            a parent assigns) and only when the room really has nothing: not while assigned tasks are listed above, waiting ones included. */}
        {totalCount === 0 && canAdd && !hasAssigned ? (
          <ThemedText type="small" themeColor="textSecondary" style={styles.emptyText}>
            {t('panelEmpty')}
          </ThemedText>
        ) : (
          tasks.map((task) => (
            <Pressable
              key={task.id}
              onPress={() => onToggleTask(task.id)}
              style={({ pressed }) => [styles.taskRow, pressed && styles.pressed]}>
              <View
                style={[
                  styles.checkbox,
                  { borderColor: theme.purple },
                  task.completed && { backgroundColor: theme.mint, borderColor: theme.mint },
                ]}>
                {task.completed ? <ThemedText style={styles.checkmark}>✓</ThemedText> : null}
              </View>

              <TaskIcon category={task.category} size={22} />

              <ThemedText
                style={[styles.taskText, task.completed && styles.completedText]}
                themeColor={task.completed ? 'textSecondary' : 'text'}
                numberOfLines={2}>
                {task.text}
              </ThemedText>

              {task.important ? <ThemedText style={styles.star}>⭐</ThemedText> : null}
            </Pressable>
          ))
        )}
      </ScrollView>

      {allDone ? (
        <ThemedText type="smallBold" themeColor="accent" style={styles.celebrateText}>
          {t('panelAllDone')}
        </ThemedText>
      ) : null}

      {canAdd ? (
      <>
      <TextInput
        value={draftText}
        onChangeText={setDraftText}
        placeholder={t('panelPlaceholder')}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { color: theme.text, borderColor: theme.backgroundSelected, backgroundColor: theme.background },
        ]}
        onSubmitEditing={handleAdd}
        returnKeyType="done"
      />
      <Pressable onPress={handleAdd} style={({ pressed }) => pressed && styles.pressed}>
        <ThemedView type="accent" style={styles.addButton}>
          <ThemedText type="smallBold" style={styles.addButtonText}>
            {t('panelAdd')}
          </ThemedText>
        </ThemedView>
      </Pressable>
      </>
      ) : null}
    </>
  );

  if (isWide) {
    return (
      <ThemedView
        type="backgroundElementOverlay"
        testID="room-panel"
        style={[
          styles.panel,
          styles.panelDocked,
          // Kitchen only (side='left'): docks to the left edge instead,
          // and caps shorter (60% vs. the default 75%) to leave guaranteed
          // clearance above the Back to Rooms button, which shares this
          // same bottom-left corner once the panel is on this side too —
          // every other room keeps the original right-docked, 75%-capped
          // shape untouched.
          isLeft ? { left: Spacing.four + insets.left } : { right: Spacing.three + insets.right },
          // Left-docked (Kitchen, landscape): shorter, so it stays clear above Back to Rooms in the lower-left corner.
          { top: ROOM_TOP_GAP, maxHeight: isLeft ? Math.min(panelMax, room * 0.6) : panelMax },
          large && { width: 320 * zoomFactor, padding: Spacing.three * zoomFactor, borderRadius: Spacing.four * zoomFactor },
        ]}>
        <ZoomBox enabled={large} factor={zoomFactor} mode="auto">
          {panelBody}
        </ZoomBox>
      </ThemedView>
    );
  }

  if (!isExpanded) {
    return (
      // The Pressable itself is what is absolutely positioned: positioning only the
      // pill inside it anchored it to the Pressable's own (zero-height) in-flow spot
      // near the top of the screen, where it covered the pet chips on a phone.
      <Pressable
        onPress={() => setIsExpanded(true)}
        accessibilityRole="button"
        accessibilityState={{ expanded: false }}
        accessibilityLabel={`${roomTasksTitle(roomName)} ${needAttention}`}
        testID="room-panel-pill"
        style={({ pressed }) => [
          styles.collapsedPillAnchor,
          isLeft ? { left: Spacing.three + insets.left } : { right: Spacing.three + insets.right },
          atBottom ? { bottom: ROOM_TOP_GAP } : { top: ROOM_TOP_GAP },
          // On a phone the Back to Rooms button sits bottom-left; a longer (Spanish) heading wraps in the space
          // that is left instead of sliding under that button.
          width < 700 ? { maxWidth: Math.max(120, width - 215) } : null,
          pressed && styles.pressed,
        ]}>
        <ThemedView type="backgroundElementOverlay" style={[styles.collapsedPill, phoneLandscape && styles.collapsedPillBig]}>
          <ThemedText type="smallBold" style={phoneLandscape ? styles.collapsedPillTextBig : undefined}>
            📋 {roomShortName(roomName)} {needAttention}
          </ThemedText>
        </ThemedView>
      </Pressable>
    );
  }

  return (
    <ThemedView
      type="backgroundElementOverlay"
      style={[
        styles.panel,
        styles.panelCollapsible,
        // Landscape phone: a column on the right, clear of Back to Rooms at the left. Narrow portrait: the full width under the top row.
        isNarrow && !atBottom ? { left: Spacing.two, right: Spacing.two } : { ...(isLeft ? { left: Spacing.three + insets.left } : { right: Spacing.three + insets.right }), width: Math.min(phoneLandscape ? 300 : 320, phoneLandscape ? Math.round(width * 0.38) : width - 220) },
        atBottom ? { bottom: ROOM_TOP_GAP } : { top: openTop },
        { maxHeight: phoneLandscape ? Math.min(panelMax, Math.round(room * 0.82)) : panelMax },
      ]}
      testID="room-panel">
      <Pressable
        onPress={() => setIsExpanded(false)}
        style={({ pressed }) => [styles.collapseButton, pressed && styles.pressed]}>
        <ThemedText type="small" themeColor="textSecondary">
          {t('panelCollapse')}
        </ThemedText>
      </Pressable>
      {panelBody}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  // Shared shape for both the desktop-docked and mobile-expanded panel —
  // soft rounded corners + the translucent pastel-pink backgroundElementOverlay
  // fill (same token Home's own Today's Tasks card and Pet Progress panel
  // use), so this reads as part of the same design system. overflow:
  // 'hidden' is what makes maxHeight below actually clip/cap the panel
  // (and keeps the rounded corners clean) instead of letting content spill
  // past it.
  panel: {
    borderRadius: Spacing.four,
    padding: Spacing.three,
    gap: Spacing.two,
    overflow: 'hidden',
  },
  // Only `top` is anchored — deliberately no `bottom` here (that was the
  // bug: with both set, the panel was forced to stretch to a fixed full
  // height no matter how little content it had). Height is now auto —
  // the panel wraps tightly around its own content (header + progress bar
  // + however tall the task list currently is + the add-task controls) —
  // with maxHeight as a safety cap against the available screen height so
  // it still can't ever grow past the viewport on a very long task list;
  // styles.list's own maxHeight is what actually makes the list scroll
  // internally once there are many tasks, keeping the rest of the panel
  // (header/progress/add controls) always visible rather than scrolled
  // away with it.
  // left/right are deliberately NOT set here — they're always supplied by
  // the side-conditional inline style in the JSX above (exactly one of
  // the two, never both; setting both would stretch this absolutely
  // positioned panel across the screen, the same class of bug the
  // top+bottom stretch fix elsewhere in this file already dealt with).
  // maxHeight here is the default (right-docked, every room but Kitchen);
  // Kitchen's left-docked override supplies its own smaller value inline.
  panelDocked: {
    position: 'absolute',
    width: 320,
  },
  // Bottom-anchored, and raised clear of the Back to Rooms button's own
  // bottom-left corner (see room-detail-screen.tsx) regardless of side —
  // also auto-height (no `top` set) up to maxHeight, same reasoning as
  // panelDocked above. left/right are supplied inline (see JSX above),
  // not here, for the same reason as panelDocked.
  panelCollapsible: {
    position: 'absolute',
  },
  // left/right supplied inline (see JSX above), not here.
  collapsedPillAnchor: {
    position: 'absolute',
  },
  // Phone held sideways only.
  collapsedPillBig: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.two + 2 },
  collapsedPillTextBig: { fontSize: 18, lineHeight: 24 },
  collapsedPill: {
    borderRadius: Spacing.five,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  collapseButton: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one + 2,
    borderRadius: Spacing.five,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
    alignSelf: 'flex-end',
  },
  pressed: {
    opacity: 0.7,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressTrack: {
    flexDirection: 'row',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  // flexGrow: 0 + a fixed maxHeight — this is what lets the list shrink
  // down to fit just a couple of short rows (no leftover blank space, see
  // panelDocked above) while also capping how tall it can grow for a long
  // task list, so IT scrolls internally rather than pushing the panel's
  // header/progress bar/add-task controls off past the edge of the screen.
  list: {
    flexGrow: 0,
  },
  emptyText: {
    textAlign: 'center',
    paddingVertical: Spacing.three,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
  },
  // Same size/radius as Home's own Today's Tasks checkbox (see
  // task-card.tsx) — reused here rather than inventing new numbers, just
  // slightly larger than this panel's previous 22px so it's easier to
  // see/tap. The border color (set inline above, theme.purple) is a more
  // saturated existing token than the old theme.backgroundSelected, for
  // a clearer unchecked-vs-checked distinction against the pink panel.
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
  taskText: {
    flex: 1,
  },
  completedText: {
    textDecorationLine: 'line-through',
  },
  star: {
    fontSize: 13,
  },
  celebrateText: {
    textAlign: 'center',
  },
  // At least 44px tall (a comfortable touch target).
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  addButton: {
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
    alignItems: 'center',
  },
  addButtonText: {
    color: '#FFFFFF',
  },
});
