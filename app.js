/**
 * Mac Studio Clock - ChronoOS Engine
 * Ultra-high precision, deep customization, sound effects toggle, customizable alarms,
 * Command 1-5 module switching, and silent hotkeys without macOS alert beeps.
 */

(function () {
  'use strict';

  // Global resilience error boundary: prevent any unhandled error from breaking UI or event loops
  window.addEventListener('error', function (e) {
    console.error('[Clock Uncaught Error Boundary]:', e.error || e.message);
  });
  window.addEventListener('unhandledrejection', function (e) {
    console.error('[Clock Unhandled Rejection Boundary]:', e.reason);
  });

  // --- Master State & Settings ---
  const DEFAULT_SETTINGS = {
    mode: 'clock', // 'clock' | 'timer' | 'stopwatch' | 'pomodoro' | 'alarms'
    clockStyle: 'seven-seg', // 'seven-seg' | 'modern' | 'analog'
    clockFont: 'sf-pro', // 'sf-pro' | 'sf-mono' | 'new-york' | 'futura' | 'din' | 'rounded' | 'impact' | 'courier'
    is24Hour: true,
    leadingZero: true,
    showSeconds: true,
    showMillis: false,
    showDayInfo: true,
    showTimezone: true,
    dateFormat: 'full', // 'full' | 'medium' | 'short' | 'iso' | 'none'
    ghostOpacity: 4, // 0 to 20%
    colonStyle: 'pulse', // 'pulse' | 'blink' | 'solid' | 'hidden'
    clockScale: 100, // 70 to 140%
    slantAngle: -6, // -15 to +15 deg
    glowIntensity: 50, // 0 to 100%
    ledColor: '#ffffff',
    bgTheme: 'oled', // 'oled', 'graphite', 'space', 'rain', 'aurora', 'matrix', 'sunset', 'custom'
    customBgData: null,
    bgDim: 30,
    bgBlur: 0,
    canvasSpeed: 10,
    wakeLockEnabled: true,

    // Audio & Sounds
    soundEnabled: true,
    alarmSound: 'chime', // 'chime' | 'digital' | 'scifi' | 'bell' | 'radar'
    timerSound: 'chime',
    alarmVolume: 80, // 0 to 100%
    tickType: 'none', // 'none' | 'mechanical' | 'quartz' | 'wood'
    ambientSound: 'none',
    ambientVolume: 50,

    // Pomodoro Customization
    pomoModeEnabled: true,
    pomoSoundEnabled: true,
    pomoFocusSec: 25 * 60,
    pomoShortSec: 5 * 60,
    pomoLongSec: 15 * 60,
    pomoFocusMins: 25,
    pomoShortMins: 5,
    pomoLongMins: 15,
    pomoMaxRounds: 4,
    pomoAutoStart: false,
    pomoSound: 'bell',
    pomoTick: 'none',

    // Window & Internet Modes
    windowStyle: 'complete', // 'complete' (macOS Title Bar & Traffic Lights) | 'frameless' (floating compact)
    mediaWindowMode: 'embedded', // 'embedded' | 'separate'

    // macOS Top Menu Bar Clock & Pomodoro & Athan
    menuBarEnabled: true,
    menuBarContent: 'athan', // 'athan' | 'both_athan' | 'clock' | 'pomodoro' | 'both' | 'auto'
    menuBarShowPomo: false,
    menuBarShowAthan: true,
    menuBarShowSeconds: true,
    menuBarShowDate: false,
    menuBarShowIcon: true,
    menuBarTracker: true,

    // Floating Draggable Clock Widget
    floatingClockEnabled: true,
    floatingClockScale: 100,
    floatingPomoEnabled: false,
    floatingPomoScale: 100,

    // Now Playing Media Widget (Draggable, Scaleable, Dismissable)
    showNowPlayingBar: true,
    nowPlayingScale: 100,

    // Islamic Prayer Times & Athan (Official Awqaf Sync & Mecca Audio)
    athanModeEnabled: true,
    athanEnabled: true,
    athanCity: 'Irbid',
    athanCustomLocation: null, // { lat, lng, city, country, source }
    athanSoundType: 'full', // 'full' | 'short' | 'mute'
    athanMaghribOffset: 5,
    athanActivePrayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true },

    // Alarms List (empty by default so no uninvited sounds play)
    alarms: []
  };

  const state = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));

  // Transient state (not saved)
  state.athanPlaying = false;
  state.athanLastTriggeredKey = '';

  state.timer = {
    totalSeconds: 300,
    remainingSeconds: 300,
    isRunning: false,
    intervalId: null,
    targetTime: null
  };

  state.sw = {
    startTime: 0,
    elapsedTime: 0,
    isRunning: false,
    rafId: null,
    laps: []
  };

  state.pomo = {
    type: 'focus',
    durations: { focus: 25 * 60, short: 5 * 60, long: 15 * 60 },
    remaining: 25 * 60,
    round: 1,
    maxRounds: 4,
    autoStart: false,
    isRunning: false,
    intervalId: null,
    targetTime: null
  };

  state.activeRingingAlarm = null;
  state.alarmRingingInterval = null;

  // --- Load & Save Settings ---
  function loadSettings() {
    try {
      const saved = localStorage.getItem('mac_studio_clock_settings_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        Object.keys(parsed).forEach(k => {
          if (parsed[k] !== undefined) state[k] = parsed[k];
        });
      }
      if (typeof state.ghostOpacity !== 'number' || isNaN(state.ghostOpacity)) {
        state.ghostOpacity = 4;
      }
      if (state.ghostOpacity > 25) state.ghostOpacity = 4;

      // Sync Pomodoro configurations into state.pomo
      if (state.pomoFocusSec) {
        state.pomo.durations.focus = state.pomoFocusSec;
      } else if (state.pomoFocusMins) {
        state.pomo.durations.focus = state.pomoFocusMins * 60;
      }
      if (state.pomoShortSec) {
        state.pomo.durations.short = state.pomoShortSec;
      } else if (state.pomoShortMins) {
        state.pomo.durations.short = state.pomoShortMins * 60;
      }
      if (state.pomoLongSec) {
        state.pomo.durations.long = state.pomoLongSec;
      } else if (state.pomoLongMins) {
        state.pomo.durations.long = state.pomoLongMins * 60;
      }
      if (state.pomoMaxRounds) state.pomo.maxRounds = state.pomoMaxRounds;
      if (state.pomoAutoStart !== undefined) state.pomo.autoStart = !!state.pomoAutoStart;
      state.pomo.remaining = state.pomo.durations[state.pomo.type || 'focus'];

      // Ensure user preference "put athan here instead of time" takes immediate effect
      if (!localStorage.getItem('mac_studio_clock_menubar_athan_migrated_v1')) {
        state.menuBarContent = 'athan';
        state.menuBarShowAthan = true;
        localStorage.setItem('mac_studio_clock_menubar_athan_migrated_v1', 'true');
        saveSettings();
      }
    } catch (e) {
      console.warn('Could not load localStorage settings:', e);
    }
  }

  function saveSettings() {
    try {
      const toSave = {};
      Object.keys(DEFAULT_SETTINGS).forEach(k => {
        toSave[k] = state[k];
      });
      localStorage.setItem('mac_studio_clock_settings_v2', JSON.stringify(toSave));
    } catch (e) {
      console.warn('Could not save to localStorage:', e);
    }
  }

  // --- DOM Elements ---
  const dom = {
    tabs: document.querySelectorAll('.tab-btn'),
    views: {
      clock: document.getElementById('view-clock'),
      timer: document.getElementById('view-timer'),
      stopwatch: document.getElementById('view-stopwatch'),
      pomodoro: document.getElementById('view-pomodoro'),
      alarms: document.getElementById('view-alarms'),
      athan: document.getElementById('view-athan'),
      media: document.getElementById('view-media'),
      tasks: document.getElementById('view-tasks')
    },
    // Tasks View Elements
    tabTasks: document.getElementById('tab-tasks'),
    tasksDateSubtitle: document.getElementById('tasks-date-subtitle'),
    tasksProgressBadge: document.getElementById('tasks-progress-badge'),
    btnClearCompletedTasks: document.getElementById('btn-clear-completed-tasks'),
    formAddTask: document.getElementById('form-add-task'),
    inputNewTask: document.getElementById('input-new-task'),
    tasksList: document.getElementById('tasks-list'),
    tasksEmptyState: document.getElementById('tasks-empty-state'),
    // Media & Audio Controls
    tabMedia: document.getElementById('tab-media'),
    btnMediaBack: document.getElementById('btn-media-back'),
    btnMediaForward: document.getElementById('btn-media-forward'),
    btnMediaReload: document.getElementById('btn-media-reload'),
    btnMediaQuran: document.getElementById('btn-media-quran'),
    btnMediaYoutube: document.getElementById('btn-media-youtube'),
    btnMediaGoogle: document.getElementById('btn-media-google'),
    inputMediaUrl: document.getElementById('input-media-url'),
    btnMediaGo: document.getElementById('btn-media-go'),
    btnMediaDetach: document.getElementById('btn-media-detach'),
    lblMediaDetach: document.getElementById('lbl-media-detach'),
    mediaViewportAnchor: document.getElementById('media-viewport-anchor'),
    mediaNowPlayingBar: document.getElementById('media-now-playing-bar'),
    nowPlayingDragHandle: document.getElementById('now-playing-drag-handle'),
    lblNowPlayingPrefix: document.getElementById('lbl-now-playing-prefix'),
    nowPlayingTitle: document.getElementById('now-playing-title'),
    nowPlayingClockTime: document.getElementById('now-playing-clock-time'),
    nowPlayingClockSeconds: document.getElementById('now-playing-clock-seconds'),
    nowPlayingClockAmpm: document.getElementById('now-playing-clock-ampm'),
    mediaToolbarTime: document.getElementById('media-toolbar-time'),
    btnMediaPip: document.getElementById('btn-media-pip'),
    btnNowPlayingScaleDown: document.getElementById('btn-now-playing-scale-down'),
    btnNowPlayingScaleUp: document.getElementById('btn-now-playing-scale-up'),
    btnNowPlayingPlaypause: document.getElementById('btn-now-playing-playpause'),
    btnNowPlayingPip: document.getElementById('btn-now-playing-pip'),
    btnNowPlayingSwitch: document.getElementById('btn-now-playing-switch'),
    btnNowPlayingClose: document.getElementById('btn-now-playing-close'),
    chkShowNowPlaying: document.getElementById('chk-show-now-playing'),
    sliderNowPlayingScale: document.getElementById('slider-now-playing-scale'),
    valNowPlayingScale: document.getElementById('val-now-playing-scale'),
    btnResetNowPlayingPos: document.getElementById('btn-reset-now-playing-pos'),
    selectWindowStyle: document.getElementById('select-window-style'),
    selectMediaWindowMode: document.getElementById('select-media-window-mode'),
    btnToggleMediaPopout: document.getElementById('btn-toggle-media-popout'),
    // Top bar
    btnToggleFont: document.getElementById('btn-toggle-font'),
    labelFont: document.getElementById('label-font'),
    btnToggleStyle: document.getElementById('btn-toggle-style'),
    labelStyle: document.getElementById('label-style'),
    btnToggle1224: document.getElementById('btn-toggle-12-24'),
    labelFormat: document.getElementById('label-format'),
    btnToggleSeconds: document.getElementById('btn-toggle-seconds'),
    labelSeconds: document.getElementById('label-seconds'),
    btnToggleFloatingTime: document.getElementById('btn-toggle-floating-time'),
    labelFloatingTime: document.getElementById('label-floating-time'),
    btnSoundToggle: document.getElementById('btn-sound-toggle'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    btnPip: document.getElementById('btn-pip'),
    btnMenuBarToggle: document.getElementById('btn-menubar-toggle'),
    topbarPomoPopover: document.getElementById('topbar-pomo-popover'),
    popPhaseDot: document.getElementById('pop-phase-dot'),
    popPhaseName: document.getElementById('pop-phase-name'),
    popLiveTime: document.getElementById('pop-live-time'),
    btnPopStartPause: document.getElementById('btn-pop-start-pause'),
    lblPopStartPause: document.getElementById('lbl-pop-start-pause'),
    popStartIcon: document.getElementById('pop-start-icon'),
    btnPopBreak: document.getElementById('btn-pop-break'),
    lblPopBreak: document.getElementById('lbl-pop-break'),
    popRoundIndicator: document.getElementById('pop-round-indicator'),
    btnPopRoundMinus: document.getElementById('btn-pop-round-minus'),
    btnPopRoundPlus: document.getElementById('btn-pop-round-plus'),
    popRoundChips: document.querySelectorAll('.pop-chip'),
    chkPopMenubarSync: document.getElementById('chk-pop-menubar-sync'),
    btnAmbientSound: document.getElementById('btn-ambient-sound'),
    btnSettings: document.getElementById('btn-settings'),
    btnFullscreen: document.getElementById('btn-fullscreen'),

    // Clock Display Elements
    clockDisplayWrap: document.getElementById('clock-digital-container'),
    sevenSegmentBoard: document.getElementById('seven-segment-board'),
    modernDigitalBoard: document.getElementById('modern-digital-board'),
    analogClockBoard: document.getElementById('analog-clock-board'),
    analogDialTicks: document.getElementById('analog-dial-ticks'),
    analogDateDay: document.getElementById('analog-date-day'),
    analogDateNum: document.getElementById('analog-date-num'),
    colon1: document.getElementById('colon-1'),
    colon2: document.getElementById('colon-2'),
    secondsPair: document.getElementById('seconds-pair'),
    ampmBadge: document.getElementById('ampm-badge'),
    ampmText: document.getElementById('ampm-text'),
    modernH: document.getElementById('modern-h'),
    modernM: document.getElementById('modern-m'),
    modernS: document.getElementById('modern-s'),
    modernAmpm: document.getElementById('modern-ampm'),
    analogHour: document.getElementById('analog-hour'),
    analogMin: document.getElementById('analog-min'),
    analogSec: document.getElementById('analog-sec'),
    clockDate: document.getElementById('clock-date'),
    clockTimezone: document.getElementById('clock-timezone'),
    clockDayInfo: document.getElementById('clock-day-info'),
    clockMillis: document.getElementById('clock-millis'),
    tzSeparator: document.getElementById('tz-separator'),
    extraSeparator: document.getElementById('extra-separator'),
    msSeparator: document.getElementById('ms-separator'),

    // Timer
    timerDisplay: document.getElementById('timer-display'),
    timerStatus: document.getElementById('timer-status'),
    timerProgressBar: document.getElementById('timer-progress-bar'),
    timerPresets: document.querySelectorAll('.preset-btn'),
    timerPicker: document.getElementById('timer-picker'),
    timerDigitH: document.getElementById('timer-digit-h'),
    timerDigitM: document.getElementById('timer-digit-m'),
    timerDigitS: document.getElementById('timer-digit-s'),
    inputH: document.getElementById('input-h'),
    inputM: document.getElementById('input-m'),
    inputS: document.getElementById('input-s'),
    btnTimerSet: document.getElementById('btn-timer-set'),
    btnTimerStart: document.getElementById('btn-timer-start'),
    btnTimerReset: document.getElementById('btn-timer-reset'),

    // Stopwatch
    swMain: document.getElementById('sw-main'),
    swMs: document.getElementById('sw-ms'),
    btnSwStart: document.getElementById('btn-sw-start'),
    btnSwLap: document.getElementById('btn-sw-lap'),
    btnSwReset: document.getElementById('btn-sw-reset'),
    lapsList: document.getElementById('laps-list'),

    // Pomodoro Elements
    headerPomoStatus: document.getElementById('header-pomo-status'),
    headerPomoTimer: document.getElementById('header-pomo-timer'),
    pomoModes: document.querySelectorAll('.pomo-mode-btn'),
    pomoBadgeDuration: document.getElementById('pomo-badge-duration'),
    pomoPicker: document.getElementById('pomo-picker'),
    pomoDigitM: document.getElementById('pomo-digit-m'),
    pomoDigitS: document.getElementById('pomo-digit-s'),
    lblPomoFocus: document.getElementById('lbl-pomo-focus'),
    lblPomoShort: document.getElementById('lbl-pomo-short'),
    lblPomoLong: document.getElementById('lbl-pomo-long'),
    btnPomoPreset25: document.getElementById('btn-pomo-preset-25'),
    btnPomoPreset50Auto: document.getElementById('btn-pomo-preset-50-auto'),
    btnPomoToggleConfig: document.getElementById('btn-pomo-toggle-config'),
    pomoTime: document.getElementById('pomo-time'),
    pomoCurRound: document.getElementById('pomo-cur-round'),
    pomoCurRoundInput: document.getElementById('pomo-cur-round-input'),
    pomoDirectRoundInput: document.getElementById('pomo-direct-round-input'),
    btnPomoRoundMinus: document.getElementById('btn-pomo-round-minus'),
    btnPomoRoundPlus: document.getElementById('btn-pomo-round-plus'),
    pomoAutoStatus: document.getElementById('pomo-auto-status'),
    pomoConfigOverlay: document.getElementById('pomo-config-overlay'),
    pomoConfigCard: document.getElementById('pomo-config-card'),
    btnPomoCustomPill: document.getElementById('btn-pomo-custom-pill'),
    btnPomoConfigClose: document.getElementById('btn-pomo-config-close'),
    btnPomoConfigCancel: document.getElementById('btn-pomo-config-cancel'),
    btnTestPomoModalSound: document.getElementById('btn-test-pomo-modal-sound'),
    pomoInputFocusH: document.getElementById('pomo-input-focus-h'),
    pomoInputFocusM: document.getElementById('pomo-input-focus-m'),
    pomoInputShortH: document.getElementById('pomo-input-short-h'),
    pomoInputShortM: document.getElementById('pomo-input-short-m'),
    pomoInputLongH: document.getElementById('pomo-input-long-h'),
    pomoInputLongM: document.getElementById('pomo-input-long-m'),
    pomoInputRounds: document.getElementById('pomo-input-rounds'),
    chkPomoAuto: document.getElementById('chk-pomo-auto'),
    btnPomoSaveConfig: document.getElementById('btn-pomo-save-config'),
    btnPomoStart: document.getElementById('btn-pomo-start'),
    btnPomoSkip: document.getElementById('btn-pomo-skip'),
    btnPomoReset: document.getElementById('btn-pomo-reset'),

    // Timer Sound Elements
    selectTimerSound: document.getElementById('select-timer-sound'),
    btnTestTimerSound: document.getElementById('btn-test-timer-sound'),

    // Drawer Pomodoro Controls
    sliderDrawerPomoFocus: document.getElementById('slider-drawer-pomo-focus'),
    valDrawerFocus: document.getElementById('val-drawer-focus'),
    sliderDrawerPomoShort: document.getElementById('slider-drawer-pomo-short'),
    valDrawerShort: document.getElementById('val-drawer-short'),
    sliderDrawerPomoLong: document.getElementById('slider-drawer-pomo-long'),
    valDrawerLong: document.getElementById('val-drawer-long'),
    sliderDrawerPomoRounds: document.getElementById('slider-drawer-pomo-rounds'),
    inputDrawerPomoRounds: document.getElementById('input-drawer-pomo-rounds'),
    valDrawerRounds: document.getElementById('val-drawer-rounds'),
    chkDrawerPomoAuto: document.getElementById('chk-drawer-pomo-auto'),
    tabPomodoro: document.getElementById('tab-pomodoro'),
    chkPomoModeEnabled: document.getElementById('chk-pomo-mode-enabled'),
    chkPomoSoundEnabled: document.getElementById('chk-pomo-sound-enabled'),
    pomoSettingsSubgroup: document.getElementById('pomo-settings-subgroup'),
    selectPomoSound: document.getElementById('select-pomo-sound'),
    btnTestPomoSound: document.getElementById('btn-test-pomo-sound'),
    selectDrawerPomoSound: document.getElementById('select-drawer-pomo-sound'),
    btnTestDrawerPomoSound: document.getElementById('btn-test-drawer-pomo-sound'),
    selectPomoTick: document.getElementById('select-pomo-tick'),
    pomoModalSelectSound: document.getElementById('pomo-modal-select-sound'),
    pomoModalSelectTick: document.getElementById('pomo-modal-select-tick'),
    pomoQuickPresets: document.querySelectorAll('.pomo-preset-btn'),
    pomoQuickPresetsWrap: document.getElementById('pomo-quick-presets'),
    pomoPresetsTag: document.getElementById('pomo-presets-tag'),
    pomoEndTimeBadge: document.getElementById('pomo-end-time-badge'),
    pomoEndTimeVal: document.getElementById('pomo-end-time-val'),

    // Alarms View Elements
    btnOpenAddAlarm: document.getElementById('btn-open-add-alarm'),
    alarmsDefaultSoundSelect: document.getElementById('alarms-default-sound-select'),
    btnTestAlarmsSound: document.getElementById('btn-test-alarms-sound'),
    addAlarmCard: document.getElementById('add-alarm-card'),
    alarmInputH: document.getElementById('alarm-input-h'),
    alarmInputM: document.getElementById('alarm-input-m'),
    alarmInputLabel: document.getElementById('alarm-input-label'),
    alarmNewSound: document.getElementById('alarm-new-sound'),
    btnTestNewAlarmSound: document.getElementById('btn-test-new-alarm-sound'),
    btnSaveAlarm: document.getElementById('btn-save-alarm'),
    btnCancelAlarm: document.getElementById('btn-cancel-alarm'),
    alarmsList: document.getElementById('alarms-list'),

    // Ringing Modal
    alarmRingingModal: document.getElementById('alarm-ringing-modal'),
    ringingAlarmTime: document.getElementById('ringing-alarm-time'),
    ringingAlarmLabel: document.getElementById('ringing-alarm-label'),
    btnAlarmSnooze: document.getElementById('btn-alarm-snooze'),
    btnAlarmDismiss: document.getElementById('btn-alarm-dismiss'),

    // Drawers & Modals
    settingsModal: document.getElementById('settings-modal'),
    btnCloseSettings: document.getElementById('btn-close-settings'),
    ambientModal: document.getElementById('ambient-modal'),
    btnCloseAmbient: document.getElementById('btn-close-ambient'),

    // Customization Settings Controls
    chkSoundEnabled: document.getElementById('chk-sound-enabled'),
    selectAlarmSound: document.getElementById('select-alarm-sound'),
    btnTestSound: document.getElementById('btn-test-sound'),
    sliderAlarmVolume: document.getElementById('slider-alarm-volume'),
    valAlarmVol: document.getElementById('val-alarm-vol'),
    selectTickType: document.getElementById('select-tick-type'),
    clockStyleRadios: document.querySelectorAll('input[name="clock-style"]'),
    fontChips: document.querySelectorAll('.font-chip'),
    colorDots: document.querySelectorAll('.color-dot'),
    customColorPicker: document.getElementById('custom-color-picker'),
    sliderGlowIntensity: document.getElementById('slider-glow-intensity'),
    valGlow: document.getElementById('val-glow'),
    sliderSlantAngle: document.getElementById('slider-slant-angle'),
    valSlant: document.getElementById('val-slant'),
    sliderClockScale: document.getElementById('slider-clock-scale'),
    valScale: document.getElementById('val-scale'),
    sliderGhostOpacity: document.getElementById('slider-ghost-opacity'),
    valGhost: document.getElementById('val-ghost'),
    selectColonStyle: document.getElementById('select-colon-style'),
    bgItems: document.querySelectorAll('.bg-item'),
    sliderCanvasSpeed: document.getElementById('slider-canvas-speed'),
    valSpeed: document.getElementById('val-speed'),
    customBgInput: document.getElementById('custom-bg-input'),
    btnClearCustomBg: document.getElementById('btn-clear-custom-bg'),
    bgDimSlider: document.getElementById('bg-dim-slider'),
    valDim: document.getElementById('val-dim'),
    bgBlurSlider: document.getElementById('bg-blur-slider'),
    valBlur: document.getElementById('val-blur'),
    chk12h: document.getElementById('chk-12h'),
    chkLeadingZero: document.getElementById('chk-leading-zero'),
    chkSeconds: document.getElementById('chk-seconds'),
    chkMillis: document.getElementById('chk-millis'),
    chkDayInfo: document.getElementById('chk-day-info'),
    chkShowTz: document.getElementById('chk-show-tz'),
    chkWakelock: document.getElementById('chk-wakelock'),
    chkMenuBarEnabled: document.getElementById('chk-menubar-enabled'),
    selectMenuBarContent: document.getElementById('select-menubar-content'),
    chkMenuBarPomo: document.getElementById('chk-menubar-pomo'),
    chkMenuBarAthan: document.getElementById('chk-menubar-athan'),
    chkMenuBarSeconds: document.getElementById('chk-menubar-seconds'),
    chkMenuBarDate: document.getElementById('chk-menubar-date'),
    chkMenuBarIcon: document.getElementById('chk-menubar-icon'),
    chkMenuBarTracker: document.getElementById('chk-menubar-tracker'),
    btnPomoPinTop: document.getElementById('btn-pomo-pin-top'),
    lblPomoPin: document.getElementById('lbl-pomo-pin'),
    selectDateFormat: document.getElementById('select-date-format'),
    btnExportSettings: document.getElementById('btn-export-settings'),
    btnResetDefaults: document.getElementById('btn-reset-defaults'),

    // Backgrounds & Canvas
    ambientCanvas: document.getElementById('ambient-canvas'),
    customBgLayer: document.getElementById('custom-bg-layer'),
    bgOverlay: document.getElementById('bg-overlay'),
    btnQuickTheme: document.getElementById('btn-quick-theme'),
    currentThemeName: document.getElementById('current-theme-name'),
    themeColorPreview: document.getElementById('theme-color-preview'),
    ambientCards: document.querySelectorAll('.ambient-card'),
    ambientVolumeSlider: document.getElementById('ambient-volume'),
    pipVideo: document.getElementById('pip-video'),
    pipFloatingDisplay: document.getElementById('pip-floating-display'),
    pipTime: document.getElementById('pip-time'),
    pipAmpm: document.getElementById('pip-ampm'),
    pipSubtext: document.getElementById('pip-subtext'),
    btnExitPip: document.getElementById('btn-exit-pip'),
    toastBanner: document.getElementById('toast-banner'),

    // Floating Draggable Clock
    floatingClockWidget: document.getElementById('floating-clock-widget'),
    floatingClockTime: document.getElementById('floating-clock-time'),
    floatingClockSeconds: document.getElementById('floating-clock-seconds'),
    floatingClockAmpm: document.getElementById('floating-clock-ampm'),
    btnCloseFloatingClock: document.getElementById('btn-close-floating-clock'),
    floatingClockResizeHandle: document.getElementById('floating-clock-resize-handle'),
    chkFloatingClock: document.getElementById('chk-floating-clock'),
    sliderFloatingScale: document.getElementById('slider-floating-scale'),
    valFloatingScale: document.getElementById('val-floating-scale'),
    btnResetFloatingPos: document.getElementById('btn-reset-floating-pos'),

    // Floating Draggable Pomodoro
    floatingPomoWidget: document.getElementById('floating-pomo-widget'),
    floatingPomoTime: document.getElementById('floating-pomo-time'),
    btnCloseFloatingPomo: document.getElementById('btn-close-floating-pomo'),
    floatingPomoResizeHandle: document.getElementById('floating-pomo-resize-handle'),
    chkFloatingPomo: document.getElementById('chk-floating-pomo'),
    sliderFloatingPomoScale: document.getElementById('slider-floating-pomo-scale'),
    valFloatingPomoScale: document.getElementById('val-floating-pomo-scale'),
    btnResetFloatingPomoPos: document.getElementById('btn-reset-floating-pomo-pos'),

    // Light / Dark Mode Toggle
    btnToggleLightMode: document.getElementById('btn-toggle-light-mode'),
    iconThemeSun: document.getElementById('icon-theme-sun'),
    iconThemeMoon: document.getElementById('icon-theme-moon'),
    chkLightMode: document.getElementById('chk-light-mode'),

    // Islamic Prayer Times & Athan
    tabAthan: document.getElementById('tab-athan'),
    chkAthanModeEnabled: document.getElementById('chk-athan-mode-enabled'),
    athanSettingsSubgroup: document.getElementById('athan-settings-subgroup'),
    btnAthanPill: document.getElementById('btn-athan-pill'),
    lblNextPrayer: document.getElementById('lbl-next-prayer'),
    athanPlayingBanner: document.getElementById('athan-playing-banner'),
    athanBannerTitle: document.getElementById('athan-banner-title'),
    athanBannerSub: document.getElementById('athan-banner-sub'),
    btnStopAthan: document.getElementById('btn-stop-athan'),
    athanCurrentCity: document.getElementById('athan-current-city'),
    btnAthanChangeCity: document.getElementById('btn-athan-change-city'),
    btnAthanAutoDetect: document.getElementById('btn-athan-auto-detect'),
    btnAthanAutoDetectSettings: document.getElementById('btn-athan-auto-detect-settings'),
    athanMethodBadge: document.getElementById('athan-method-badge'),
    athanHijriDate: document.getElementById('athan-hijri-date'),
    athanGregorianDate: document.getElementById('athan-gregorian-date'),
    athanHeroPrayerAr: document.getElementById('athan-hero-prayer-ar'),
    athanHeroPrayerEn: document.getElementById('athan-hero-prayer-en'),
    athanHeroCountdown: document.getElementById('athan-hero-countdown'),
    athanHeroTime: document.getElementById('athan-hero-time'),
    btnTestMeccaAthan: document.getElementById('btn-test-mecca-athan'),
    lblTestAthan: document.getElementById('lbl-test-athan'),
    btnHeroStopAthan: document.getElementById('btn-hero-stop-athan'),
    modalCityPicker: document.getElementById('modal-city-picker'),
    btnCloseCityPicker: document.getElementById('btn-close-city-picker'),
    inputCitySearch: document.getElementById('input-city-search'),
    btnCityModalAutoDetect: document.getElementById('btn-city-modal-auto-detect'),
    cityPickerList: document.getElementById('city-picker-list'),
    timeFajr: document.getElementById('time-fajr'),
    timeSunrise: document.getElementById('time-sunrise'),
    timeDhuhr: document.getElementById('time-dhuhr'),
    timeAsr: document.getElementById('time-asr'),
    timeMaghrib: document.getElementById('time-maghrib'),
    timeIsha: document.getElementById('time-isha'),
    prayerCards: document.querySelectorAll('.prayer-card'),
    prayerBellToggles: document.querySelectorAll('.prayer-bell-toggle'),
    chkAthanEnabled: document.getElementById('chk-athan-enabled'),
    selectAthanCity: document.getElementById('select-athan-city'),
    selectAthanAudioType: document.getElementById('select-athan-audio-type'),
    btnTestAthanSettings: document.getElementById('btn-test-athan-settings'),
    sliderMaghribOffset: document.getElementById('slider-maghrib-offset'),
    valMaghribOffset: document.getElementById('val-maghrib-offset')
  };

  // --- SVG 7-Segment Definitions ---
  const SEGMENTS_SVG = {
    a: '10,9 14,5 46,5 50,9 45,14 15,14',
    b: '51,10 55,14 52,46 48,50 44,46 47,14',
    c: '48,52 52,56 49,88 45,92 41,88 44,56',
    d: '10,93 15,88 45,88 50,93 46,97 14,97',
    e: '9,56 13,52 16,56 13,88 9,92 6,88',
    f: '12,14 16,10 19,14 16,46 12,50 9,46',
    g: '14,51 18,47 42,47 46,51 42,55 18,55'
  };

  const DIGIT_MAP = {
    '0': ['a', 'b', 'c', 'd', 'e', 'f'],
    '1': ['b', 'c'],
    '2': ['a', 'b', 'd', 'e', 'g'],
    '3': ['a', 'b', 'c', 'd', 'g'],
    '4': ['b', 'c', 'f', 'g'],
    '5': ['a', 'c', 'd', 'f', 'g'],
    '6': ['a', 'c', 'd', 'e', 'f', 'g'],
    '7': ['a', 'b', 'c'],
    '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    '9': ['a', 'b', 'c', 'd', 'f', 'g'],
    ' ': []
  };

  const digitElements = {
    h1: document.getElementById('d-h1'),
    h2: document.getElementById('d-h2'),
    m1: document.getElementById('d-m1'),
    m2: document.getElementById('d-m2'),
    s1: document.getElementById('d-s1'),
    s2: document.getElementById('d-s2')
  };

  function initSevenSegmentSVGs() {
    Object.values(digitElements).forEach(svg => {
      svg.innerHTML = `
        <g id="digit-skew-group" transform="skewX(${state.slantAngle})">
          <polygon class="seg-polygon seg-a seg-off" points="${SEGMENTS_SVG.a}" />
          <polygon class="seg-polygon seg-b seg-off" points="${SEGMENTS_SVG.b}" />
          <polygon class="seg-polygon seg-c seg-off" points="${SEGMENTS_SVG.c}" />
          <polygon class="seg-polygon seg-d seg-off" points="${SEGMENTS_SVG.d}" />
          <polygon class="seg-polygon seg-e seg-off" points="${SEGMENTS_SVG.e}" />
          <polygon class="seg-polygon seg-f seg-off" points="${SEGMENTS_SVG.f}" />
          <polygon class="seg-polygon seg-g seg-off" points="${SEGMENTS_SVG.g}" />
        </g>
      `;
    });
  }

  function updateDigitSkew() {
    Object.values(digitElements).forEach(svg => {
      const g = svg.querySelector('#digit-skew-group');
      if (g) g.setAttribute('transform', `skewX(${state.slantAngle})`);
    });
    document.documentElement.style.setProperty('--slant-angle', `${state.slantAngle}deg`);
  }

  function setDigitValue(svgEl, char) {
    const activeSegs = DIGIT_MAP[char] || [];
    ['a', 'b', 'c', 'd', 'e', 'f', 'g'].forEach(segKey => {
      const polygon = svgEl.querySelector(`.seg-${segKey}`);
      if (polygon) {
        if (activeSegs.includes(segKey)) {
          polygon.classList.add('seg-on');
          polygon.classList.remove('seg-off');
        } else {
          polygon.classList.remove('seg-on');
          polygon.classList.add('seg-off');
        }
      }
    });
  }

  // --- Toast Notification ---
  let toastTimeout = null;
  function showToast(message) {
    dom.toastBanner.textContent = message;
    dom.toastBanner.classList.remove('hide');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      dom.toastBanner.classList.add('hide');
    }, 2400);
  }

  // --- Procedural Web Audio Engine ---
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  }

  // Comprehensive Alert Sound Synthesizers
  function playAlertSound(type = state.alarmSound) {
    if (!state.soundEnabled || type === 'none') return;
    try {
      const ctx = getAudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const vol = Math.max(0.12, (state.alarmVolume / 100) * 0.75);

      if (type === 'chime') {
        // Melodic C Major Arpeggio Chime
        const notes = [523.25, 659.25, 783.99, 1046.50];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.12);
          gain.gain.setValueAtTime(0, now + idx * 0.12);
          gain.gain.linearRampToValueAtTime(vol, now + idx * 0.12 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 1.4);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.12);
          osc.stop(now + idx * 0.12 + 1.5);
        });
      } else if (type === 'digital') {
        // Retro Digital Beep (Beep-Beep-Beep)
        for (let i = 0; i < 3; i++) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(2040, now + i * 0.14);
          gain.gain.setValueAtTime(0, now + i * 0.14);
          gain.gain.linearRampToValueAtTime(vol * 0.5, now + i * 0.14 + 0.01);
          gain.gain.setValueAtTime(vol * 0.5, now + i * 0.14 + 0.07);
          gain.gain.linearRampToValueAtTime(0, now + i * 0.14 + 0.08);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + i * 0.14);
          osc.stop(now + i * 0.14 + 0.09);
        }
      } else if (type === 'scifi') {
        // Futuristic Cyberpunk Synth
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(vol * 0.6, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.85);
      } else if (type === 'bell') {
        // Tibetan Singing Bowl / Soft Bell
        const freqs = [432, 864, 1296];
        freqs.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0, now);
          gain.gain.linearRampToValueAtTime(vol / (idx + 1), now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 2.3);
        });
      } else if (type === 'radar') {
        // Sonar / Radar Pulse Ping
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1400, now);
        osc.frequency.exponentialRampToValueAtTime(700, now + 0.25);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.3);
      }
    } catch (e) {
      console.warn('Audio play error:', e);
    }
  }

  // Dedicated Pomodoro Completion Chime (Multi-bell sequence + macOS native alert)
  async function playPomodoroRing() {
    if (!state.soundEnabled || state.pomoSoundEnabled === false) return;
    const snd = state.pomoSound || 'bell';
    if (snd === 'none') return;

    try {
      // 1. Native macOS alert bridge (Glass chime)
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.playSystemSound) {
        window.webkit.messageHandlers.playSystemSound.postMessage({});
      }

      // 2. Web Audio Synthesizer (Triple bell chime)
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }

      playAlertSound(snd);
      setTimeout(() => {
        if (state.soundEnabled && state.pomoSoundEnabled !== false && state.pomoSound !== 'none') {
          playAlertSound(snd);
        }
      }, 750);
      setTimeout(() => {
        if (state.soundEnabled && state.pomoSoundEnabled !== false && state.pomoSound !== 'none') {
          playAlertSound(snd);
        }
      }, 1500);
    } catch (e) {
      console.warn('Pomodoro chime error:', e);
    }
  }

  // Pomodoro Focus Ticking Sound during active countdown
  function playPomodoroTickSound() {
    if (!state.soundEnabled || state.pomoSoundEnabled === false || !state.pomoTick || state.pomoTick === 'none') return;
    if (!state.pomo || !state.pomo.isRunning) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const type = state.pomoTick;
      if (type === 'quartz') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2200, now);
        gain.gain.setValueAtTime(0.015, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);
      } else if (type === 'mechanical') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1100, now);
        gain.gain.setValueAtTime(0.02, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      } else if (type === 'wood') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(420, now);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.03);
    } catch (e) {}
  }
  window.playPomodoroRing = playPomodoroRing;

  function setMasterMute(enabled) {
    state.soundEnabled = enabled;
    if (dom.iconSoundOn && dom.iconSoundOff) {
      dom.iconSoundOn.classList.toggle('hide', !state.soundEnabled);
      dom.iconSoundOff.classList.toggle('hide', state.soundEnabled);
    }
    if (dom.chkSoundEnabled) dom.chkSoundEnabled.checked = state.soundEnabled;

    if (!state.soundEnabled) {
      stopAmbientSound();
      if (audioCtx && audioCtx.state !== 'suspended') {
        audioCtx.suspend().catch(() => {});
      }
      showToast('🔇 All Sounds Muted (Hotkey: M)');
    } else {
      if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
      showToast('🔊 Sound Effects Enabled');
    }
    saveSettings();
  }

  // Clock Ticking Sound
  function playTickSound() {
    if (!state.soundEnabled || state.tickType === 'none') return;
    try {
      const ctx = getAudioContext();
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      if (state.tickType === 'mechanical') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1200, now);
        gain.gain.setValueAtTime(0.03, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
      } else if (state.tickType === 'quartz') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2400, now);
        gain.gain.setValueAtTime(0.02, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
      } else if (state.tickType === 'wood') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(450, now);
        gain.gain.setValueAtTime(0.05, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);
      }

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } catch (e) {}
  }

  // Ambient Soundscapes
  let ambientNodes = null;
  function stopAmbientSound() {
    if (ambientNodes) {
      try {
        if (ambientNodes.source) ambientNodes.source.stop();
        if (ambientNodes.gain) ambientNodes.gain.disconnect();
      } catch (e) {}
      ambientNodes = null;
    }
  }

  function startAmbientSound(type) {
    stopAmbientSound();
    if (type === 'none' || !state.soundEnabled) return;

    try {
      const ctx = getAudioContext();
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);

      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime((state.ambientVolume / 100) * 0.35, ctx.currentTime);

      if (type === 'whitenoise') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(800, ctx.currentTime);
        whiteNoise.connect(filter);
        filter.connect(masterGain);
      } else if (type === 'rain') {
        const filter1 = ctx.createBiquadFilter();
        filter1.type = 'lowpass';
        filter1.frequency.setValueAtTime(1200, ctx.currentTime);
        const filter2 = ctx.createBiquadFilter();
        filter2.type = 'highpass';
        filter2.frequency.setValueAtTime(300, ctx.currentTime);
        whiteNoise.connect(filter1);
        filter1.connect(filter2);
        filter2.connect(masterGain);
      } else if (type === 'waves') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(350, ctx.currentTime);
        const lfo = ctx.createOscillator();
        lfo.frequency.setValueAtTime(0.12, ctx.currentTime);
        const lfoGain = ctx.createGain();
        lfoGain.gain.setValueAtTime(250, ctx.currentTime);
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        whiteNoise.connect(filter);
        filter.connect(masterGain);
      }

      masterGain.connect(ctx.destination);
      whiteNoise.start();
      ambientNodes = { source: whiteNoise, gain: masterGain };
    } catch (e) {
      console.warn('Ambient sound error:', e);
    }
  }

  // --- Dynamic Canvas Background Engine ---
  const canvas = dom.ambientCanvas;
  const ctx = canvas.getContext('2d');
  let canvasAnimationId = null;
  let canvasMode = 'none';

  function resizeCanvas() {
    canvas.width = window.innerWidth * window.devicePixelRatio;
    canvas.height = window.innerHeight * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  }

  const stars = [];
  function initStars() {
    stars.length = 0;
    const count = 300;
    for (let i = 0; i < count; i++) {
      stars.push({
        x: (Math.random() - 0.5) * window.innerWidth * 2,
        y: (Math.random() - 0.5) * window.innerHeight * 2,
        z: Math.random() * window.innerWidth,
        size: Math.random() * 2 + 1
      });
    }
  }

  const raindrops = [];
  function initRain() {
    raindrops.length = 0;
    const count = 160;
    for (let i = 0; i < count; i++) {
      raindrops.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        length: Math.random() * 25 + 15,
        speed: Math.random() * 8 + 6,
        opacity: Math.random() * 0.4 + 0.1
      });
    }
  }

  const matrixCols = [];
  const matrixChars = '0123456789ABCDEF0123456789アカサタナハマヤラワン';
  function initMatrix() {
    matrixCols.length = 0;
    const colCount = Math.floor(window.innerWidth / 18);
    for (let i = 0; i < colCount; i++) {
      matrixCols.push({
        x: i * 18,
        y: Math.random() * window.innerHeight,
        speed: Math.random() * 3 + 2
      });
    }
  }

  function startCanvasAnimation(theme) {
    if (canvasAnimationId) {
      cancelAnimationFrame(canvasAnimationId);
      canvasAnimationId = null;
    }
    resizeCanvas();

    if (theme === 'space') {
      canvasMode = 'space';
      initStars();
      runStarfieldLoop();
    } else if (theme === 'rain') {
      canvasMode = 'rain';
      initRain();
      runRainLoop();
    } else if (theme === 'matrix') {
      canvasMode = 'matrix';
      initMatrix();
      runMatrixLoop();
    } else {
      canvasMode = 'none';
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function runStarfieldLoop() {
    if (canvasMode !== 'space' || document.hidden) {
      canvasAnimationId = null;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const speedMult = state.canvasSpeed / 10;
    ctx.fillStyle = '#05070e';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;

    stars.forEach(star => {
      star.z -= 2.5 * speedMult;
      if (star.z <= 0) {
        star.z = w;
        star.x = (Math.random() - 0.5) * w * 2;
        star.y = (Math.random() - 0.5) * h * 2;
      }
      const k = 180 / star.z;
      const px = star.x * k + cx;
      const py = star.y * k + cy;

      if (px >= 0 && px <= w && py >= 0 && py <= h) {
        const size = (1 - star.z / w) * star.size * 2;
        const alpha = (1 - star.z / w) * 0.85;
        ctx.fillStyle = `rgba(200, 220, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.6, size), 0, Math.PI * 2);
        ctx.fill();
      }
    });

    canvasAnimationId = requestAnimationFrame(runStarfieldLoop);
  }

  function runRainLoop() {
    if (canvasMode !== 'rain' || document.hidden) {
      canvasAnimationId = null;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const speedMult = state.canvasSpeed / 10;
    ctx.fillStyle = 'rgba(10, 16, 22, 0.4)';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(180, 210, 240, 0.5)';
    ctx.lineWidth = 1.2;

    raindrops.forEach(drop => {
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x + 2, drop.y + drop.length);
      ctx.stroke();

      drop.y += drop.speed * speedMult;
      drop.x += 0.8;

      if (drop.y > h) {
        drop.y = -drop.length;
        drop.x = Math.random() * w;
      }
    });

    canvasAnimationId = requestAnimationFrame(runRainLoop);
  }

  function runMatrixLoop() {
    if (canvasMode !== 'matrix' || document.hidden) {
      canvasAnimationId = null;
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const speedMult = state.canvasSpeed / 10;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#00ff66';
    ctx.font = '14px monospace';

    matrixCols.forEach(col => {
      const char = matrixChars[Math.floor(Math.random() * matrixChars.length)];
      ctx.fillText(char, col.x, col.y);

      col.y += 18 * speedMult;
      if (col.y > h && Math.random() > 0.97) {
        col.y = 0;
      }
    });

    canvasAnimationId = requestAnimationFrame(runMatrixLoop);
  }

  // --- Background & Theme Engine ---
  const THEME_NAMES = {
    oled: 'OLED Black',
    light: 'Studio Light',
    graphite: 'Graphite Dark',
    space: 'Starfield Warp',
    rain: 'Cozy Rain',
    aurora: 'Aurora Waves',
    matrix: 'Matrix Rain',
    sunset: 'Neon Sunset',
    custom: 'Custom Wallpaper'
  };

  function applyTheme(theme) {
    state.bgTheme = theme;
    const isLight = theme === 'light';
    state.lightMode = isLight;

    document.body.className = `theme-${theme} font-${state.clockStyle}${isLight ? ' light-mode' : ''}`;

    dom.bgItems.forEach(item => {
      item.classList.toggle('active', item.dataset.bg === theme);
    });

    if (dom.currentThemeName) dom.currentThemeName.textContent = THEME_NAMES[theme] || theme;

    if (dom.iconThemeSun && dom.iconThemeMoon) {
      dom.iconThemeSun.classList.toggle('hide', isLight);
      dom.iconThemeMoon.classList.toggle('hide', !isLight);
    }
    if (dom.chkLightMode) {
      dom.chkLightMode.checked = isLight;
    }

    if (theme === 'custom' && state.customBgData) {
      dom.customBgLayer.style.backgroundImage = `url(${state.customBgData})`;
      dom.customBgLayer.style.opacity = '1';
      dom.customBgLayer.style.filter = `blur(${state.bgBlur}px)`;
      dom.btnClearCustomBg.classList.remove('hide');
    } else {
      dom.customBgLayer.style.opacity = '0';
      if (theme !== 'custom') dom.btnClearCustomBg.classList.add('hide');
    }

    startCanvasAnimation(theme);
    saveSettings();
  }

  function toggleLightDarkMode() {
    if (state.bgTheme === 'light' || state.lightMode) {
      applyTheme('oled');
      showToast('Switched to Dark Mode (OLED Black)');
    } else {
      applyTheme('light');
      showToast('Switched to Light Mode (Studio Light)');
    }
  }

  window.toggleLightDarkMode = toggleLightDarkMode;

  function cycleNextTheme() {
    const themeKeys = ['oled', 'light', 'graphite', 'space', 'rain', 'aurora', 'matrix', 'sunset'];
    const currentIdx = themeKeys.indexOf(state.bgTheme);
    const nextIdx = (currentIdx + 1) % themeKeys.length;
    applyTheme(themeKeys[nextIdx]);
    showToast(`Theme: ${THEME_NAMES[themeKeys[nextIdx]]}`);
  }

  function setLedColor(color) {
    state.ledColor = color;
    document.documentElement.style.setProperty('--led-color', color);

    let r = 255, g = 255, b = 255;
    if (color.startsWith('#') && color.length === 7) {
      r = parseInt(color.slice(1, 3), 16);
      g = parseInt(color.slice(3, 5), 16);
      b = parseInt(color.slice(5, 7), 16);
    }
    const glowAlpha = (state.glowIntensity / 100) * 0.9;
    document.documentElement.style.setProperty('--led-glow', `rgba(${r}, ${g}, ${b}, ${glowAlpha})`);
    dom.themeColorPreview.style.background = color;

    dom.colorDots.forEach(dot => {
      dot.classList.toggle('active', dot.dataset.color.toLowerCase() === color.toLowerCase());
    });
    if (dom.customColorPicker) dom.customColorPicker.value = color;
    saveSettings();
  }

  function initAnalogDialTicks() {
    if (!dom.analogDialTicks) return;
    let ticksHtml = '';
    const cx = 200, cy = 200, rOuter = 188;

    for (let i = 0; i < 60; i++) {
      const angleDeg = i * 6;
      const angleRad = (angleDeg - 90) * (Math.PI / 180);
      const isMajor = i % 5 === 0;
      const tickLength = isMajor ? 16 : 8;
      const rInner = rOuter - tickLength;

      const x1 = cx + rOuter * Math.cos(angleRad);
      const y1 = cy + rOuter * Math.sin(angleRad);
      const x2 = cx + rInner * Math.cos(angleRad);
      const y2 = cy + rInner * Math.sin(angleRad);

      const cls = isMajor ? 'analog-tick-major' : 'analog-tick-minor';
      ticksHtml += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${cls}" />`;
    }

    // Add 12, 3, 6, 9 numerals
    const numerals = [
      { text: '12', x: 200, y: 55 },
      { text: '3', x: 345, y: 200 },
      { text: '6', x: 200, y: 345 },
      { text: '9', x: 55, y: 200 }
    ];
    numerals.forEach(n => {
      ticksHtml += `<text x="${n.x}" y="${n.y}" class="analog-numeral">${n.text}</text>`;
    });

    dom.analogDialTicks.innerHTML = ticksHtml;
  }

  const FONT_MAP = {
    'sf-pro': { name: 'SF Pro', family: '-apple-system, BlinkMacSystemFont, "SF Pro Display", sans-serif', weight: '200' },
    'sf-mono': { name: 'SF Mono', family: '"SF Mono", Menlo, Monaco, Consolas, monospace', weight: '300' },
    'new-york': { name: 'New York', family: '"New York", "Times New Roman", Georgia, serif', weight: '300' },
    'futura': { name: 'Futura', family: 'Futura, "Avenir Next", "Trebuchet MS", sans-serif', weight: '400' },
    'din': { name: 'DIN Tech', family: '"DIN Alternate", "DIN Condensed", "Franklin Gothic Medium", sans-serif', weight: '700' },
    'rounded': { name: 'Rounded', family: '"SF Pro Rounded", system-ui, -apple-system, sans-serif', weight: '300' },
    'impact': { name: 'Impact', family: 'Impact, "Arial Black", sans-serif', weight: '400' },
    'courier': { name: 'Typewriter', family: '"Courier New", Courier, monospace', weight: '500' }
  };

  function setClockFont(fontKey, skipStyleSwitch = false) {
    if (!FONT_MAP[fontKey]) fontKey = 'sf-pro';
    state.clockFont = fontKey;
    const fontInfo = FONT_MAP[fontKey];

    document.documentElement.style.setProperty('--font-clock-face', fontInfo.family);
    if (dom.modernDigitalBoard) {
      dom.modernDigitalBoard.style.fontFamily = fontInfo.family;
      dom.modernDigitalBoard.style.fontWeight = fontInfo.weight;
    }

    if (dom.fontChips) {
      dom.fontChips.forEach(chip => {
        chip.classList.toggle('active', chip.dataset.font === fontKey);
      });
    }

    if (!skipStyleSwitch && state.clockStyle === 'seven-seg') {
      setClockStyle('modern');
    }

    if (dom.labelFont) {
      dom.labelFont.textContent = fontInfo.name.toUpperCase();
    }

    saveSettings();
    showToast(`Font: ${fontInfo.name}`);
  }
  window.setClockFont = setClockFont;

  function cycleNextFont() {
    const keys = Object.keys(FONT_MAP);
    const curIdx = keys.indexOf(state.clockFont);
    const nextIdx = (curIdx + 1) % keys.length;
    setClockFont(keys[nextIdx]);
  }
  window.cycleNextFont = cycleNextFont;

  function setClockStyle(style) {
    state.clockStyle = style;
    dom.sevenSegmentBoard.classList.toggle('hide', style !== 'seven-seg');
    dom.modernDigitalBoard.classList.toggle('hide', style !== 'modern');
    dom.analogClockBoard.classList.toggle('hide', style !== 'analog');

    if (dom.labelStyle) {
      if (style === 'analog') {
        dom.labelStyle.textContent = 'ANALOG';
      } else if (style === 'seven-seg') {
        dom.labelStyle.textContent = '7-SEG';
      } else {
        dom.labelStyle.textContent = 'DIGITAL';
      }
    }

    if (dom.labelFont) {
      const fontInfo = FONT_MAP[state.clockFont] || FONT_MAP['sf-pro'];
      dom.labelFont.textContent = fontInfo.name.toUpperCase();
    }

    dom.clockStyleRadios.forEach(radio => {
      radio.checked = radio.value === style;
      radio.closest('.radio-card').classList.toggle('active', radio.value === style);
    });

    document.getElementById('group-led-color').classList.toggle('hide', false);
    saveSettings();
  }

  function toggleAnalogDigital() {
    if (state.clockStyle === 'seven-seg') {
      setClockStyle('modern');
      const fontInfo = FONT_MAP[state.clockFont] || FONT_MAP['sf-pro'];
      showToast(`Switched to Modern Font (${fontInfo.name})`);
    } else if (state.clockStyle === 'modern') {
      setClockStyle('analog');
      showToast('Switched to Analog Watch Dial');
    } else {
      setClockStyle('seven-seg');
      showToast('Switched to 7-Segment Digital');
    }
  }

  function toggleSeconds(forcedValue) {
    state.showSeconds = typeof forcedValue === 'boolean' ? forcedValue : !state.showSeconds;
    if (dom.chkSeconds) dom.chkSeconds.checked = state.showSeconds;
    if (dom.labelSeconds) dom.labelSeconds.textContent = state.showSeconds ? 'SEC ON' : 'SEC OFF';
    if (dom.btnToggleSeconds) dom.btnToggleSeconds.classList.toggle('off', !state.showSeconds);
    if (dom.sevenSegmentBoard) dom.sevenSegmentBoard.classList.toggle('no-seconds', !state.showSeconds);
    if (dom.modernDigitalBoard) dom.modernDigitalBoard.classList.toggle('no-seconds', !state.showSeconds);
    updateClockDisplay();
    saveSettings();
    showToast(`Seconds: ${state.showSeconds ? 'ENABLED' : 'DISABLED'}`);
  }
  window.toggleSeconds = toggleSeconds;

  // --- Clock Core Engine (Adaptive & High Efficiency) ---
  let lastSecond = -1;
  let lastMinute = -1;
  let clockAnimationId = null;
  let clockTimeoutId = null;

  function updateClockDisplay() {
    if (clockAnimationId) {
      cancelAnimationFrame(clockAnimationId);
      clockAnimationId = null;
    }
    if (clockTimeoutId) {
      clearTimeout(clockTimeoutId);
      clockTimeoutId = null;
    }

    try {
      const now = new Date();
      const hours = now.getHours();
      const minutes = now.getMinutes();
      const seconds = now.getSeconds();
      const millis = now.getMilliseconds();

      // 12-Hour vs 24-Hour calculation
      let isPm = false;
      let displayHours = hours;

      if (!state.is24Hour) {
        isPm = hours >= 12;
        displayHours = hours % 12;
        if (displayHours === 0) displayHours = 12;
      }

      let hStr = String(displayHours);
      if (state.leadingZero || state.is24Hour) {
        hStr = hStr.padStart(2, '0');
      } else {
        hStr = hStr.padStart(2, ' ');
      }
      const mStr = String(minutes).padStart(2, '0');
      const sStr = String(seconds).padStart(2, '0');

      // 1-Second Boundary Updates: runs strictly once per second to prevent 120 FPS CPU thrashing
      if (seconds !== lastSecond) {
        lastSecond = seconds;
        playTickSound();
        playPomodoroTickSound();
        updateAthanTicker(now);
        updateMenuBarStatus(hStr, mStr, sStr, isPm, now);

        // 1. Seven-Segment SVG Display
        if (state.clockStyle === 'seven-seg') {
          if (digitElements.h1) setDigitValue(digitElements.h1, hStr[0]);
          if (digitElements.h2) setDigitValue(digitElements.h2, hStr[1]);
          if (digitElements.m1) setDigitValue(digitElements.m1, mStr[0]);
          if (digitElements.m2) setDigitValue(digitElements.m2, mStr[1]);

          if (state.showSeconds) {
            if (digitElements.s1) setDigitValue(digitElements.s1, sStr[0]);
            if (digitElements.s2) setDigitValue(digitElements.s2, sStr[1]);
            if (dom.secondsPair) dom.secondsPair.classList.remove('hide');
            if (dom.colon2) dom.colon2.classList.remove('hide');
          } else {
            if (dom.secondsPair) dom.secondsPair.classList.add('hide');
            if (dom.colon2) dom.colon2.classList.add('hide');
          }

          if (!state.is24Hour) {
            if (dom.ampmBadge) dom.ampmBadge.classList.remove('hide');
            if (dom.ampmText) dom.ampmText.textContent = isPm ? 'PM' : 'AM';
          } else {
            if (dom.ampmBadge) dom.ampmBadge.classList.add('hide');
          }
        }

        // 2. Modern Typography Display
        if (state.clockStyle === 'modern') {
          if (dom.modernH) dom.modernH.textContent = hStr.trim();
          if (dom.modernM) dom.modernM.textContent = mStr;
          if (dom.modernS) {
            dom.modernS.textContent = sStr;
            dom.modernS.style.display = state.showSeconds ? 'inline' : 'none';
          }
          const blinks = dom.modernDigitalBoard ? dom.modernDigitalBoard.querySelectorAll('.colon-blink') : [];
          if (blinks.length > 1) {
            blinks[1].style.display = state.showSeconds ? 'inline' : 'none';
          }

          if (dom.modernAmpm) {
            dom.modernAmpm.textContent = !state.is24Hour ? (isPm ? 'PM' : 'AM') : '';
          }
        }

        // Date formatting
        if (dom.clockDate) {
          if (state.dateFormat === 'none') {
            dom.clockDate.classList.add('hide');
          } else {
            dom.clockDate.classList.remove('hide');
            if (state.dateFormat === 'full') {
              dom.clockDate.textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
            } else if (state.dateFormat === 'medium') {
              dom.clockDate.textContent = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
            } else if (state.dateFormat === 'short') {
              dom.clockDate.textContent = now.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });
            } else if (state.dateFormat === 'iso') {
              dom.clockDate.textContent = now.toISOString().slice(0, 10);
            }
          }
        }

        // Timezone
        if (dom.clockTimezone && dom.tzSeparator) {
          if (state.showTimezone) {
            dom.clockTimezone.classList.remove('hide');
            dom.tzSeparator.classList.remove('hide');
            try {
              const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
              dom.clockTimezone.textContent = tzName.replace('_', ' ');
            } catch (e) {
              dom.clockTimezone.textContent = 'Local Time';
            }
          } else {
            dom.clockTimezone.classList.add('hide');
            dom.tzSeparator.classList.add('hide');
          }
        }

        // Day & Week Info
        if (dom.clockDayInfo && dom.extraSeparator) {
          if (state.showDayInfo) {
            dom.clockDayInfo.classList.remove('hide');
            dom.extraSeparator.classList.remove('hide');
            const startOfYear = new Date(now.getFullYear(), 0, 1);
            const dayOfYear = Math.floor((now - startOfYear) / (24 * 60 * 60 * 1000)) + 1;
            const weekNumber = Math.ceil((((now - startOfYear) / 86400000) + startOfYear.getDay() + 1) / 7);
            dom.clockDayInfo.textContent = `Wk ${weekNumber} • Day ${dayOfYear}`;
          } else {
            dom.clockDayInfo.classList.add('hide');
            dom.extraSeparator.classList.add('hide');
          }
        }

        // Floating Draggable Clock Widget update
        if (dom.floatingClockWidget) {
          if (state.floatingClockEnabled && !isPipActive) {
            dom.floatingClockWidget.classList.remove('hide');
            if (dom.floatingClockTime) {
              dom.floatingClockTime.textContent = `${hStr}:${mStr}`;
            }
            if (dom.floatingClockSeconds) {
              dom.floatingClockSeconds.textContent = state.showSeconds ? `:${sStr}` : '';
              dom.floatingClockSeconds.style.display = state.showSeconds ? 'inline' : 'none';
            }
            if (dom.floatingClockAmpm) {
              dom.floatingClockAmpm.textContent = !state.is24Hour ? (isPm ? 'PM' : 'AM') : '';
              dom.floatingClockAmpm.style.display = !state.is24Hour ? 'inline' : 'none';
            }
          } else {
            dom.floatingClockWidget.classList.add('hide');
          }
        }

        // Now Playing Bar Clock Pill update
        if (dom.nowPlayingClockTime) {
          dom.nowPlayingClockTime.textContent = `${hStr}:${mStr}`;
        }
        if (dom.nowPlayingClockSeconds) {
          dom.nowPlayingClockSeconds.textContent = state.showSeconds ? `:${sStr}` : '';
          dom.nowPlayingClockSeconds.style.display = state.showSeconds ? 'inline' : 'none';
        }
        if (dom.nowPlayingClockAmpm) {
          dom.nowPlayingClockAmpm.textContent = !state.is24Hour ? (isPm ? 'PM' : 'AM') : '';
          dom.nowPlayingClockAmpm.style.display = !state.is24Hour ? 'inline' : 'none';
        }

        // Media Toolbar Live Clock update
        if (dom.mediaToolbarTime) {
          const timeStr = state.showSeconds ? `${hStr}:${mStr}:${sStr}` : `${hStr}:${mStr}`;
          const ampmStr = !state.is24Hour ? (isPm ? ' PM' : ' AM') : '';
          dom.mediaToolbarTime.textContent = `${timeStr}${ampmStr}`;
        }
      }

      // Check minute boundary for alarms check
      if (minutes !== lastMinute) {
        lastMinute = minutes;
        checkAlarms(now);
      }

      // 3. Analog Clock Display (sub-second smooth sweep)
      if (state.clockStyle === 'analog') {
        const secDegrees = (seconds + millis / 1000) * 6;
        const minDegrees = (minutes + seconds / 60) * 6;
        const hourDegrees = ((hours % 12) + minutes / 60) * 30;

        if (dom.analogSec) {
          dom.analogSec.style.transform = `rotate(${secDegrees}deg)`;
          dom.analogSec.style.display = state.showSeconds ? 'block' : 'none';
        }
        if (dom.analogMin) dom.analogMin.style.transform = `rotate(${minDegrees}deg)`;
        if (dom.analogHour) dom.analogHour.style.transform = `rotate(${hourDegrees}deg)`;

        if (dom.analogDateDay && dom.analogDateNum) {
          const shortDays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
          dom.analogDateDay.textContent = shortDays[now.getDay()];
          dom.analogDateNum.textContent = String(now.getDate());
        }
      }

      // Milliseconds display (sub-second)
      if (dom.clockMillis && dom.msSeparator) {
        if (state.showMillis) {
          dom.clockMillis.textContent = '.' + String(millis).padStart(3, '0');
          dom.clockMillis.classList.remove('hide');
          dom.msSeparator.classList.remove('hide');
        } else {
          dom.clockMillis.classList.add('hide');
          dom.msSeparator.classList.add('hide');
        }
      }

      // Floating Mini PiP Update
      if (isPipActive && dom.pipTime) {
        if (state.mode === 'pomodoro') {
          dom.pipTime.textContent = formatTime(state.pomo.remaining);
          dom.pipAmpm.textContent = state.pomo.type.toUpperCase();
          dom.pipSubtext.textContent = `Round ${state.pomo.round} of ${state.pomo.maxRounds}`;
        } else if (state.mode === 'timer') {
          dom.pipTime.textContent = formatTime(state.timer.remainingSeconds);
          dom.pipAmpm.textContent = state.timer.isRunning ? 'RUN' : 'PAUSED';
          dom.pipSubtext.textContent = 'Countdown Timer';
        } else if (state.mode === 'stopwatch') {
          dom.pipTime.textContent = dom.swMain.textContent;
          dom.pipAmpm.textContent = dom.swMs.textContent;
          dom.pipSubtext.textContent = 'Stopwatch';
        } else {
          dom.pipTime.textContent = state.showSeconds ? `${hStr}:${mStr}:${sStr}` : `${hStr}:${mStr}`;
          dom.pipAmpm.textContent = !state.is24Hour ? (isPm ? 'PM' : 'AM') : '';
          dom.pipSubtext.textContent = dom.clockDate ? dom.clockDate.textContent : '';
        }
      }

      // PiP stream rendering
      if (document.pictureInPictureElement === dom.pipVideo) {
        renderPipFrame(hStr, mStr, sStr, isPm);
      }
    } catch (err) {
      console.error('Clock update error:', err);
    } finally {
      const needsHighFrequency = (state.clockStyle === 'analog') ||
                                 state.showMillis ||
                                 (isPipActive && document.pictureInPictureElement === dom.pipVideo);

      if (needsHighFrequency && !document.hidden) {
        clockAnimationId = requestAnimationFrame(updateClockDisplay);
      } else {
        const msUntilNextSecond = Math.max(25, 1000 - new Date().getMilliseconds());
        clockTimeoutId = setTimeout(updateClockDisplay, msUntilNextSecond);
      }
    }
  }

  // Resume immediately and sync when tab / window gains visibility
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (clockTimeoutId) clearTimeout(clockTimeoutId);
      if (clockAnimationId) cancelAnimationFrame(clockAnimationId);
      updateClockDisplay();
      if (canvasMode === 'space') runStarfieldLoop();
      else if (canvasMode === 'rain') runRainLoop();
      else if (canvasMode === 'matrix') runMatrixLoop();
    } else {
      if (canvasAnimationId) {
        cancelAnimationFrame(canvasAnimationId);
        canvasAnimationId = null;
      }
    }
  });

  // --- Picture-in-Picture Engine ---
  let isPipActive = false;
  let pipCanvas = null;
  let pipCtx = null;

  window.setPipActive = function (active) {
    isPipActive = !!active;
    document.body.classList.toggle('pip-mode', isPipActive);
    if (dom.pipFloatingDisplay) {
      dom.pipFloatingDisplay.classList.toggle('hide', !isPipActive);
    }
    if (dom.floatingClockWidget) {
      dom.floatingClockWidget.classList.toggle('hide', !state.floatingClockEnabled || isPipActive);
    }
    if (!isPipActive && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (isPipActive) {
      updateClockDisplay();
      showToast('Picture-in-Picture Active (Double-click or ⎋ to expand)');
    } else {
      showToast('Returned to Full Clock Studio');
    }
  };

  function initPipCanvas() {
    pipCanvas = document.createElement('canvas');
    pipCanvas.width = 512;
    pipCanvas.height = 256;
    pipCtx = pipCanvas.getContext('2d');
  }

  function renderPipFrame(hStr, mStr, sStr, isPm) {
    if (!pipCtx) return;
    pipCtx.fillStyle = '#0a0a0c';
    pipCtx.fillRect(0, 0, 512, 256);

    pipCtx.fillStyle = state.ledColor;
    pipCtx.font = 'bold 92px "SF Mono", monospace';
    pipCtx.textAlign = 'center';
    pipCtx.textBaseline = 'middle';

    const text = state.showSeconds ? `${hStr}:${mStr}:${sStr}` : `${hStr}:${mStr}`;
    pipCtx.fillText(text, 256, 120);

    pipCtx.font = '22px sans-serif';
    pipCtx.fillStyle = '#86868b';
    const subText = (!state.is24Hour ? (isPm ? 'PM  •  ' : 'AM  •  ') : '') + dom.clockDate.textContent;
    pipCtx.fillText(subText, 256, 195);
  }

  function toggleMediaVideoPiP() {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
      window.webkit.messageHandlers.mediaNav.postMessage({ action: 'togglePiP' });
    }
    showToast('Toggled Video Picture-in-Picture (P)');
  }
  window.toggleMediaVideoPiP = toggleMediaVideoPiP;

  async function togglePictureInPicture() {
    // 1. Native macOS Clock.app Bridge (Smooth Cocoa floating window)
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.togglePip) {
      window.webkit.messageHandlers.togglePip.postMessage({});
      return;
    }

    // 2. Modern Document Picture-in-Picture API (Chrome, Edge, Opera)
    if ('documentPictureInPicture' in window) {
      try {
        if (window.documentPictureInPicture.window) {
          window.documentPictureInPicture.window.close();
          return;
        }
        const pipWin = await window.documentPictureInPicture.requestWindow({
          width: 300,
          height: 100
        });

        // Copy styles
        [...document.styleSheets].forEach((styleSheet) => {
          try {
            const cssRules = [...styleSheet.cssRules].map((rule) => rule.cssText).join('');
            const style = document.createElement('style');
            style.textContent = cssRules;
            pipWin.document.head.appendChild(style);
          } catch (e) {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.type = styleSheet.type;
            link.media = styleSheet.media;
            link.href = styleSheet.href;
            pipWin.document.head.appendChild(link);
          }
        });

        const pipBox = document.createElement('div');
        pipBox.style.cssText = 'background:#000; color:#fff; width:100vw; height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center; font-family:"SF Mono", monospace;';
        const pipTimeText = document.createElement('div');
        pipTimeText.style.cssText = `font-size: 40px; font-weight: bold; color: ${state.ledColor}; text-shadow: 0 0 12px ${state.ledColor};`;
        const pipDateText = document.createElement('div');
        pipDateText.style.cssText = 'font-size: 13px; color: #86868b; margin-top: 4px;';
        pipBox.appendChild(pipTimeText);
        pipBox.appendChild(pipDateText);
        pipWin.document.body.style.margin = '0';
        pipWin.document.body.appendChild(pipBox);

        const syncPipWin = () => {
          const now = new Date();
          pipTimeText.textContent = now.toLocaleTimeString();
          pipDateText.textContent = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
        };
        syncPipWin();
        const pInt = setInterval(syncPipWin, 500);
        pipWin.addEventListener('unload', () => clearInterval(pInt));
        showToast('Document Picture-in-Picture Active');
        return;
      } catch (err) {
        console.warn('Document PiP failed, trying fallback:', err);
      }
    }

    // 3. Fallback Video Canvas PiP
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return;
      }
      if (!pipCanvas) initPipCanvas();
      renderPipFrame('12', '00', '00', false);

      if (typeof pipCanvas.captureStream === 'function') {
        const stream = pipCanvas.captureStream(30);
        dom.pipVideo.srcObject = stream;
        await dom.pipVideo.play();
        if (dom.pipVideo.requestPictureInPicture) {
          await dom.pipVideo.requestPictureInPicture();
          showToast('Picture-in-Picture Floating Window Active');
          return;
        }
      }
    } catch (e) {
      console.warn('HTML5 Video PiP failed:', e);
    }

    // 4. In-App Mini PiP Window Fallback
    window.setPipActive(!isPipActive);
  }

  // --- In-App Draggable Floating Clock Widget ---
  function clampFloatingClockInWindow() {
    const widget = dom.floatingClockWidget;
    if (!widget || widget.classList.contains('hide')) return;
    const rect = widget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const maxX = Math.max(10, window.innerWidth - rect.width - 10);
    const maxY = Math.max(42, window.innerHeight - rect.height - 10);
    let newX = Math.min(Math.max(10, rect.left), maxX);
    let newY = Math.min(Math.max(42, rect.top), maxY);

    if (newX < 90 && newY < 48) {
      newY = 48;
    }

    widget.style.left = newX + 'px';
    widget.style.top = newY + 'px';
    widget.style.right = 'auto';
  }

  function setFloatingClockScale(scalePercent, save = true) {
    const scale = Math.min(250, Math.max(60, Math.round(scalePercent)));
    state.floatingClockScale = scale;
    if (dom.floatingClockWidget) {
      dom.floatingClockWidget.style.setProperty('--fc-scale', (scale / 100).toFixed(2));
    }
    if (dom.sliderFloatingScale) {
      dom.sliderFloatingScale.value = scale;
    }
    if (dom.valFloatingScale) {
      dom.valFloatingScale.textContent = `${scale}%`;
    }
    if (save) {
      saveSettings();
    }
    clampFloatingClockInWindow();
  }

  window.setFloatingClockScale = setFloatingClockScale;

  function setFloatingClockEnabled(enabled) {
    state.floatingClockEnabled = !!enabled;
    if (dom.chkFloatingClock) {
      dom.chkFloatingClock.checked = state.floatingClockEnabled;
    }
    if (dom.btnToggleFloatingTime) {
      dom.btnToggleFloatingTime.classList.toggle('active', state.floatingClockEnabled);
      dom.btnToggleFloatingTime.classList.toggle('off', !state.floatingClockEnabled);
    }
    if (dom.labelFloatingTime) {
      dom.labelFloatingTime.textContent = state.floatingClockEnabled ? 'FLOAT ON' : 'FLOAT OFF';
    }
    if (dom.floatingClockWidget) {
      dom.floatingClockWidget.classList.toggle('hide', !state.floatingClockEnabled);
    }
    saveSettings();
    updateClockDisplay();
  }

  window.setFloatingClockEnabled = setFloatingClockEnabled;
  window.toggleFloatingClock = function (enable) {
    if (enable !== undefined) {
      setFloatingClockEnabled(enable);
    } else {
      setFloatingClockEnabled(!state.floatingClockEnabled);
    }
  };

  function setupFloatingClockDrag() {
    const widget = dom.floatingClockWidget;
    if (!widget) return;

    if (state.floatingClockEnabled === undefined) {
      state.floatingClockEnabled = true;
    }

    // Apply saved scale and state
    setFloatingClockScale(state.floatingClockScale || 100, false);
    setFloatingClockEnabled(state.floatingClockEnabled !== false);

    // Restore saved position
    try {
      const savedPos = localStorage.getItem('chrono_floating_clock_pos');
      if (savedPos) {
        const { x, y } = JSON.parse(savedPos);
        if (typeof x === 'number' && typeof y === 'number') {
          const maxX = Math.max(10, window.innerWidth - 140);
          const maxY = Math.max(42, window.innerHeight - 45);
          let clampedX = Math.min(Math.max(10, x), maxX);
          let clampedY = Math.min(Math.max(42, y), maxY);
          if (clampedX < 90 && clampedY < 48) {
            clampedY = 48;
          }
          widget.style.left = clampedX + 'px';
          widget.style.top = clampedY + 'px';
          widget.style.right = 'auto';
        }
      }
    } catch (e) {
      console.warn('Could not restore floating clock pos:', e);
    }

    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let elemStartX = 0;
    let elemStartY = 0;

    widget.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#btn-close-floating-clock') || e.target.closest('#floating-clock-resize-handle')) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;

      const rect = widget.getBoundingClientRect();
      elemStartX = rect.left;
      elemStartY = rect.top;

      try {
        widget.setPointerCapture(e.pointerId);
      } catch (_) {}
      widget.classList.add('is-dragging');
      e.preventDefault();
    });

    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;

      let newX = elemStartX + dx;
      let newY = elemStartY + dy;

      const rect = widget.getBoundingClientRect();
      const maxX = Math.max(10, window.innerWidth - rect.width - 10);
      const maxY = Math.max(42, window.innerHeight - rect.height - 10);

      newX = Math.min(Math.max(10, newX), maxX);
      newY = Math.min(Math.max(42, newY), maxY);

      if (newX < 90 && newY < 48) {
        newY = 48;
      }

      widget.style.left = newX + 'px';
      widget.style.top = newY + 'px';
      widget.style.right = 'auto';
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        widget.releasePointerCapture(e.pointerId);
      } catch (_) {}
      widget.classList.remove('is-dragging');

      const rect = widget.getBoundingClientRect();
      try {
        localStorage.setItem('chrono_floating_clock_pos', JSON.stringify({ x: rect.left, y: rect.top }));
      } catch (_) {}
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Interactive Resizing: Bottom-right drag handle
    const resizeHandle = dom.floatingClockResizeHandle;
    let isResizing = false;
    let resizeStartX = 0;
    let resizeStartScale = 100;
    let resizeStartWidth = 100;

    if (resizeHandle) {
      resizeHandle.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        isResizing = true;
        resizeStartX = e.clientX;
        resizeStartScale = state.floatingClockScale || 100;
        const rect = widget.getBoundingClientRect();
        resizeStartWidth = Math.max(60, rect.width);
        try {
          resizeHandle.setPointerCapture(e.pointerId);
        } catch (_) {}
        widget.classList.add('is-resizing');
      });

      window.addEventListener('pointermove', (e) => {
        if (!isResizing) return;
        const dx = e.clientX - resizeStartX;
        const factor = 1 + (dx / resizeStartWidth);
        const newScale = Math.min(250, Math.max(60, Math.round(resizeStartScale * factor)));
        setFloatingClockScale(newScale, false);
      });

      const endResize = (e) => {
        if (!isResizing) return;
        isResizing = false;
        try {
          resizeHandle.releasePointerCapture(e.pointerId);
        } catch (_) {}
        widget.classList.remove('is-resizing');
        setFloatingClockScale(state.floatingClockScale, true);
      };

      window.addEventListener('pointerup', endResize);
      window.addEventListener('pointercancel', endResize);
    }

    // Interactive Resizing: Wheel / Trackpad scroll zooming over widget
    widget.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = -e.deltaY;
      if (Math.abs(delta) < 1) return;
      const step = delta > 0 ? 5 : -5;
      const nextScale = Math.min(250, Math.max(60, (state.floatingClockScale || 100) + step));
      if (nextScale !== state.floatingClockScale) {
        setFloatingClockScale(nextScale, true);
      }
    }, { passive: false });

    // Keep within window on resize
    window.addEventListener('resize', clampFloatingClockInWindow);

    // Close button
    if (dom.btnCloseFloatingClock) {
      dom.btnCloseFloatingClock.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setFloatingClockEnabled(false);
        showToast('Floating time closed. Re-enable in Settings (⌘,)');
      });
    }

    // Header quick button
    if (dom.btnToggleFloatingTime) {
      dom.btnToggleFloatingTime.addEventListener('click', (e) => {
        e.preventDefault();
        setFloatingClockEnabled(!state.floatingClockEnabled);
        showToast(`Floating Time: ${state.floatingClockEnabled ? 'ON' : 'OFF'}`);
      });
    }

    // Settings drawer checkbox
    if (dom.chkFloatingClock) {
      dom.chkFloatingClock.addEventListener('change', (e) => {
        setFloatingClockEnabled(e.target.checked);
        showToast(`Floating Time: ${e.target.checked ? 'ON' : 'OFF'}`);
      });
    }

    // Settings drawer scale slider
    if (dom.sliderFloatingScale) {
      dom.sliderFloatingScale.addEventListener('input', (e) => {
        setFloatingClockScale(Number(e.target.value), false);
      });
      dom.sliderFloatingScale.addEventListener('change', (e) => {
        setFloatingClockScale(Number(e.target.value), true);
      });
    }

    // Settings drawer reset position button
    if (dom.btnResetFloatingPos) {
      dom.btnResetFloatingPos.addEventListener('click', (e) => {
        e.preventDefault();
        try {
          localStorage.removeItem('chrono_floating_clock_pos');
        } catch (_) {}
        if (widget) {
          widget.style.left = 'auto';
          widget.style.top = '76px';
          widget.style.right = '28px';
        }
        setFloatingClockScale(100, true);
        setFloatingClockEnabled(true);
        showToast('Floating Clock reset to default (100%)');
      });
    }
  }

  // --- Floating Pomodoro Widget: Draggable, Rescalable, Dismissable ---
  function clampFloatingPomoInWindow() {
    const widget = dom.floatingPomoWidget;
    if (!widget || widget.classList.contains('hide')) return;
    const rect = widget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const maxX = Math.max(10, window.innerWidth - rect.width - 10);
    const maxY = Math.max(42, window.innerHeight - rect.height - 10);
    let newX = Math.min(Math.max(10, rect.left), maxX);
    let newY = Math.min(Math.max(42, rect.top), maxY);

    if (newX < 90 && newY < 48) {
      newY = 48;
    }

    widget.style.left = newX + 'px';
    widget.style.top = newY + 'px';
    widget.style.right = 'auto';
  }

  function setFloatingPomoScale(scalePercent, save = true) {
    const scale = Math.min(250, Math.max(60, Math.round(scalePercent)));
    state.floatingPomoScale = scale;
    if (dom.floatingPomoWidget) {
      dom.floatingPomoWidget.style.setProperty('--fp-scale', (scale / 100).toFixed(2));
    }
    if (dom.sliderFloatingPomoScale) {
      dom.sliderFloatingPomoScale.value = scale;
    }
    if (dom.valFloatingPomoScale) {
      dom.valFloatingPomoScale.textContent = `${scale}%`;
    }
    if (save) {
      saveSettings();
    }
    clampFloatingPomoInWindow();
  }
  window.setFloatingPomoScale = setFloatingPomoScale;

  function setFloatingPomoEnabled(enabled) {
    state.floatingPomoEnabled = !!enabled;
    if (dom.chkFloatingPomo) {
      dom.chkFloatingPomo.checked = state.floatingPomoEnabled;
    }
    if (dom.floatingPomoWidget) {
      dom.floatingPomoWidget.classList.toggle('hide', !state.floatingPomoEnabled);
    }
    saveSettings();
    updatePomoUI();
  }
  window.setFloatingPomoEnabled = setFloatingPomoEnabled;
  window.toggleFloatingPomo = function (enable) {
    if (enable !== undefined) {
      setFloatingPomoEnabled(enable);
    } else {
      setFloatingPomoEnabled(!state.floatingPomoEnabled);
    }
  };

  function setupFloatingPomoDrag() {
    const widget = dom.floatingPomoWidget;
    if (!widget) return;

    if (state.floatingPomoEnabled === undefined) {
      state.floatingPomoEnabled = false;
    }

    setFloatingPomoScale(state.floatingPomoScale || 100, false);
    setFloatingPomoEnabled(state.floatingPomoEnabled !== false);

    // Restore saved position
    try {
      const savedPos = localStorage.getItem('chrono_floating_pomo_pos');
      if (savedPos) {
        const { x, y } = JSON.parse(savedPos);
        if (typeof x === 'number' && typeof y === 'number') {
          const maxX = Math.max(10, window.innerWidth - 140);
          const maxY = Math.max(42, window.innerHeight - 45);
          let clampedX = Math.min(Math.max(10, x), maxX);
          let clampedY = Math.min(Math.max(42, y), maxY);
          if (clampedX < 90 && clampedY < 48) {
            clampedY = 48;
          }
          widget.style.left = clampedX + 'px';
          widget.style.top = clampedY + 'px';
          widget.style.right = 'auto';
        }
      }
    } catch (e) {
      console.warn('Could not restore floating pomo pos:', e);
    }

    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let elemStartX = 0;
    let elemStartY = 0;

    widget.addEventListener('pointerdown', (e) => {
      if (e.target.closest('#btn-close-floating-pomo') || e.target.closest('#floating-pomo-resize-handle')) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;

      const rect = widget.getBoundingClientRect();
      elemStartX = rect.left;
      elemStartY = rect.top;

      try {
        widget.setPointerCapture(e.pointerId);
      } catch (_) {}
      widget.classList.add('is-dragging');
      e.preventDefault();
    });

    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;

      let newX = elemStartX + dx;
      let newY = elemStartY + dy;

      const rect = widget.getBoundingClientRect();
      const maxX = Math.max(10, window.innerWidth - rect.width - 10);
      const maxY = Math.max(42, window.innerHeight - rect.height - 10);

      newX = Math.min(Math.max(10, newX), maxX);
      newY = Math.min(Math.max(42, newY), maxY);

      if (newX < 90 && newY < 48) {
        newY = 48;
      }

      widget.style.left = newX + 'px';
      widget.style.top = newY + 'px';
      widget.style.right = 'auto';
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        widget.releasePointerCapture(e.pointerId);
      } catch (_) {}
      widget.classList.remove('is-dragging');

      const rect = widget.getBoundingClientRect();
      try {
        localStorage.setItem('chrono_floating_pomo_pos', JSON.stringify({ x: rect.left, y: rect.top }));
      } catch (_) {}
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Interactive Resizing: Bottom-right drag handle
    const resizeHandle = dom.floatingPomoResizeHandle;
    let isResizing = false;
    let resizeStartX = 0;
    let resizeStartScale = 100;
    let resizeStartWidth = 100;

    if (resizeHandle) {
      resizeHandle.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        isResizing = true;
        resizeStartX = e.clientX;
        resizeStartScale = state.floatingPomoScale || 100;
        const rect = widget.getBoundingClientRect();
        resizeStartWidth = Math.max(60, rect.width);
        try {
          resizeHandle.setPointerCapture(e.pointerId);
        } catch (_) {}
        widget.classList.add('is-resizing');
      });

      window.addEventListener('pointermove', (e) => {
        if (!isResizing) return;
        const dx = e.clientX - resizeStartX;
        const factor = 1 + (dx / resizeStartWidth);
        const newScale = Math.min(250, Math.max(60, Math.round(resizeStartScale * factor)));
        setFloatingPomoScale(newScale, false);
      });

      const endResize = (e) => {
        if (!isResizing) return;
        isResizing = false;
        try {
          resizeHandle.releasePointerCapture(e.pointerId);
        } catch (_) {}
        widget.classList.remove('is-resizing');
        setFloatingPomoScale(state.floatingPomoScale, true);
      };

      window.addEventListener('pointerup', endResize);
      window.addEventListener('pointercancel', endResize);
    }

    // Scroll zooming
    widget.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = Math.sign(e.deltaY);
      const step = delta > 0 ? -5 : 5;
      const current = state.floatingPomoScale || 100;
      const newScale = Math.min(250, Math.max(60, current + step));
      setFloatingPomoScale(newScale, true);
    }, { passive: false });

    // Keep within window on resize
    window.addEventListener('resize', clampFloatingPomoInWindow);

    // Close button
    if (dom.btnCloseFloatingPomo) {
      dom.btnCloseFloatingPomo.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setFloatingPomoEnabled(false);
        showToast('Floating Pomodoro closed. Re-enable in Settings (⌘,)');
      });
    }

    // Settings drawer checkbox
    if (dom.chkFloatingPomo) {
      dom.chkFloatingPomo.addEventListener('change', (e) => {
        setFloatingPomoEnabled(e.target.checked);
        showToast(`Floating Pomodoro: ${e.target.checked ? 'ON' : 'OFF'}`);
      });
    }

    // Settings drawer scale slider
    if (dom.sliderFloatingPomoScale) {
      dom.sliderFloatingPomoScale.addEventListener('input', (e) => {
        setFloatingPomoScale(Number(e.target.value), false);
      });
      dom.sliderFloatingPomoScale.addEventListener('change', (e) => {
        setFloatingPomoScale(Number(e.target.value), true);
      });
    }

    // Settings drawer reset position button
    if (dom.btnResetFloatingPomoPos) {
      dom.btnResetFloatingPomoPos.addEventListener('click', (e) => {
        e.preventDefault();
        try {
          localStorage.removeItem('chrono_floating_pomo_pos');
        } catch (_) {}
        if (widget) {
          widget.style.left = 'auto';
          widget.style.top = '76px';
          widget.style.right = '170px';
        }
        setFloatingPomoScale(100, true);
        setFloatingPomoEnabled(true);
        showToast('Floating Pomodoro reset to default (100%)');
      });
    }
  }

  // --- Now Playing Bar: Rescaleable, Draggable, Dismissable Widget ---
  function setNowPlayingScale(scalePercent, save = true) {
    const scale = Math.min(160, Math.max(65, Math.round(scalePercent)));
    state.nowPlayingScale = scale;
    if (dom.mediaNowPlayingBar) {
      dom.mediaNowPlayingBar.style.setProperty('--np-scale', (scale / 100).toFixed(2));
    }
    if (dom.sliderNowPlayingScale) {
      dom.sliderNowPlayingScale.value = scale;
    }
    if (dom.valNowPlayingScale) {
      dom.valNowPlayingScale.textContent = `${scale}%`;
    }
    if (save) {
      saveSettings();
    }
    clampNowPlayingInWindow();
  }

  function clampNowPlayingInWindow() {
    const bar = dom.mediaNowPlayingBar;
    if (!bar || bar.classList.contains('hide')) return;
    if (!bar.classList.contains('is-custom-pos')) return;
    const rect = bar.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const maxX = Math.max(10, window.innerWidth - rect.width - 10);
    const maxY = Math.max(38, window.innerHeight - rect.height - 10);
    let newX = Math.min(Math.max(10, rect.left), maxX);
    let newY = Math.min(Math.max(38, rect.top), maxY);

    bar.style.left = newX + 'px';
    bar.style.top = newY + 'px';
    bar.style.bottom = 'auto';
    bar.style.right = 'auto';
  }

  function resetNowPlayingPosition() {
    const bar = dom.mediaNowPlayingBar;
    if (!bar) return;
    bar.classList.remove('is-custom-pos');
    bar.style.left = '50%';
    bar.style.top = 'auto';
    bar.style.bottom = '52px';
    bar.style.right = 'auto';
    bar.style.transform = '';
    try {
      localStorage.removeItem('chrono_now_playing_pos');
    } catch (_) {}
    setNowPlayingScale(100, true);
    setNowPlayingVisible(true);
    showToast('Now Playing Bar Position & Scale Reset');
  }

  function setNowPlayingVisible(visible) {
    state.showNowPlayingBar = !!visible;
    if (dom.chkShowNowPlaying) {
      dom.chkShowNowPlaying.checked = state.showNowPlayingBar;
    }
    if (dom.mediaNowPlayingBar) {
      dom.mediaNowPlayingBar.classList.toggle('hide', !state.showNowPlayingBar);
    }
    saveSettings();
    showToast(state.showNowPlayingBar ? 'Now Playing Bar Enabled' : 'Now Playing Bar Hidden (Re-enable in Settings)');
  }

  function setupNowPlayingDrag() {
    const bar = dom.mediaNowPlayingBar;
    if (!bar) return;

    setNowPlayingScale(state.nowPlayingScale || 100, false);

    if (state.showNowPlayingBar === false) {
      bar.classList.add('hide');
    } else if (mediaPlaybackInfo.mediaTitle && mediaPlaybackInfo.mediaTitle !== 'YouTube') {
      bar.classList.remove('hide');
    }

    if (dom.chkShowNowPlaying) {
      dom.chkShowNowPlaying.checked = state.showNowPlayingBar !== false;
      dom.chkShowNowPlaying.addEventListener('change', (e) => {
        setNowPlayingVisible(e.target.checked);
      });
    }

    if (dom.btnNowPlayingScaleDown) {
      dom.btnNowPlayingScaleDown.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setNowPlayingScale((state.nowPlayingScale || 100) - 10, true);
      });
    }

    if (dom.btnNowPlayingScaleUp) {
      dom.btnNowPlayingScaleUp.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setNowPlayingScale((state.nowPlayingScale || 100) + 10, true);
      });
    }

    if (dom.btnNowPlayingClose) {
      dom.btnNowPlayingClose.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setNowPlayingVisible(false);
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'closeMedia' });
        }
      });
    }

    if (dom.sliderNowPlayingScale) {
      dom.sliderNowPlayingScale.addEventListener('input', (e) => {
        setNowPlayingScale(Number(e.target.value), false);
      });
      dom.sliderNowPlayingScale.addEventListener('change', (e) => {
        setNowPlayingScale(Number(e.target.value), true);
      });
    }

    if (dom.btnResetNowPlayingPos) {
      dom.btnResetNowPlayingPos.addEventListener('click', (e) => {
        e.preventDefault();
        resetNowPlayingPosition();
      });
    }

    // Restore saved position
    try {
      const savedPos = localStorage.getItem('chrono_now_playing_pos');
      if (savedPos) {
        const { x, y } = JSON.parse(savedPos);
        if (typeof x === 'number' && typeof y === 'number') {
          const maxX = Math.max(10, window.innerWidth - 140);
          const maxY = Math.max(38, window.innerHeight - 45);
          let clampedX = Math.min(Math.max(10, x), maxX);
          let clampedY = Math.min(Math.max(38, y), maxY);
          bar.classList.add('is-custom-pos');
          bar.style.left = clampedX + 'px';
          bar.style.top = clampedY + 'px';
          bar.style.bottom = 'auto';
          bar.style.right = 'auto';
        }
      }
    } catch (_) {}

    // Pointer Dragging
    const handle = dom.nowPlayingDragHandle || bar;
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let elemStartX = 0;
    let elemStartY = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      const rect = bar.getBoundingClientRect();
      elemStartX = rect.left;
      elemStartY = rect.top;

      bar.classList.add('is-custom-pos');
      bar.classList.add('is-dragging');
      bar.style.left = elemStartX + 'px';
      bar.style.top = elemStartY + 'px';
      bar.style.bottom = 'auto';
      bar.style.right = 'auto';

      try {
        handle.setPointerCapture(e.pointerId);
      } catch (_) {}
      e.preventDefault();
    });

    window.addEventListener('pointermove', (e) => {
      if (!isDragging) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;

      let newX = elemStartX + dx;
      let newY = elemStartY + dy;

      const rect = bar.getBoundingClientRect();
      const maxX = Math.max(10, window.innerWidth - rect.width - 10);
      const maxY = Math.max(38, window.innerHeight - rect.height - 10);

      newX = Math.min(Math.max(10, newX), maxX);
      newY = Math.min(Math.max(38, newY), maxY);

      bar.style.left = newX + 'px';
      bar.style.top = newY + 'px';
    });

    const endDrag = (e) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch (_) {}
      bar.classList.remove('is-dragging');

      const rect = bar.getBoundingClientRect();
      try {
        localStorage.setItem('chrono_now_playing_pos', JSON.stringify({ x: rect.left, y: rect.top }));
      } catch (_) {}
    };

    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);

    // Mouse wheel resizing while hovering over Now Playing bar
    bar.addEventListener('wheel', (e) => {
      e.preventDefault();
      const delta = -e.deltaY;
      if (Math.abs(delta) < 1) return;
      const step = delta > 0 ? 5 : -5;
      const nextScale = Math.min(160, Math.max(65, (state.nowPlayingScale || 100) + step));
      if (nextScale !== state.nowPlayingScale) {
        setNowPlayingScale(nextScale, true);
      }
    }, { passive: false });

    window.addEventListener('resize', clampNowPlayingInWindow);
  }

  // --- macOS Top Menu Bar Status Item Bridge ---
  let lastMenuBarUpdate = 0;
  let lastPostedMenuBarPayloadKey = null;

  function updateMenuBarStatus(hStr, mStr, sStr, isPm, now) {
    if (!now) now = new Date();
    if (!hStr) {
      let hours = now.getHours();
      isPm = hours >= 12;
      let displayHours = hours;
      if (!state.is24Hour) {
        displayHours = hours % 12;
        if (displayHours === 0) displayHours = 12;
      }
      hStr = String(displayHours).padStart(2, '0');
      mStr = String(now.getMinutes()).padStart(2, '0');
      sStr = String(now.getSeconds()).padStart(2, '0');
    }

    const shouldShowPomo = state.menuBarShowPomo || state.menuBarContent === 'pomodoro';
    const shouldShowAthan = state.menuBarShowAthan || state.menuBarContent === 'athan' || state.menuBarContent === 'both_athan';
    const isEnabled = state.menuBarEnabled || shouldShowPomo || shouldShowAthan;

    if (!isEnabled) {
      if (lastPostedMenuBarPayloadKey !== '') {
        lastPostedMenuBarPayloadKey = '';
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.updateMenuBar) {
          window.webkit.messageHandlers.updateMenuBar.postMessage({ text: '' });
        }
      }
      return;
    }

    // Build Clock String
    const clockParts = [];
    if (state.menuBarShowIcon) clockParts.push('🕒');
    if (state.menuBarShowDate) {
      const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      clockParts.push(`${days[now.getDay()]} ${now.getDate()} ${months[now.getMonth()]}`);
    }
    const timeStr = `${hStr}:${mStr}` + (state.menuBarShowSeconds ? `:${sStr}` : '') + (!state.is24Hour ? ` ${isPm ? 'PM' : 'AM'}` : '');
    clockParts.push(timeStr);
    const clockText = clockParts.join(' ');

    // Build Pomodoro String
    const pomoPhase = state.pomo.type === 'focus' ? 'Focus' : state.pomo.type === 'short' ? 'Break' : 'Long Break';
    const pomoTime = formatTime(state.pomo.remaining);
    const pomoText = `🍅 ${pomoTime} (${pomoPhase} R${state.pomo.round}/${state.pomo.maxRounds})`;

    // Build Athan String
    let athanText = '';
    let nextPrayerName = '';
    let nextPrayerTime = '';
    let nextPrayerCountdown = '';
    if (window.AthanEngine && state.athanModeEnabled !== false) {
      const { today, tomorrow } = getCachedPrayers(now);
      if (today) {
        const next = AthanEngine.getNextPrayer(now, today, tomorrow);
        if (next) {
          const prayerTime = AthanEngine.formatTimeDisplay(next.time, state.is24Hour);
          const countdownFormatted = AthanEngine.formatCountdown(next.diffSeconds);
          nextPrayerName = next.nameEn;
          nextPrayerTime = prayerTime;
          nextPrayerCountdown = countdownFormatted;

          const icon = state.menuBarShowIcon ? '🕌 ' : '';
          if (next.diffSeconds <= 0) {
            athanText = `${icon}${next.nameEn} Now (${prayerTime})`;
          } else if (state.menuBarShowSeconds !== false) {
            // Synchronized second-by-second countdown matching the interface: 🕌 Isha 07:17 PM (00:02:00)
            athanText = `${icon}${next.nameEn} ${prayerTime} (${countdownFormatted})`;
          } else {
            const mLeft = Math.ceil(next.diffSeconds / 60);
            const countStr = mLeft > 60 ? `${Math.floor(mLeft / 60)}h ${mLeft % 60}m` : `${mLeft}m`;
            athanText = `${icon}${next.nameEn} ${prayerTime} (in ${countStr})`;
          }
        }
      }
    }

    let text = '';
    const contentChoice = state.menuBarShowAthan
      ? (state.menuBarContent === 'both_athan' ? 'both_athan' : 'athan')
      : state.menuBarShowPomo
      ? 'pomodoro'
      : (state.menuBarContent || 'athan');

    if (contentChoice === 'athan') {
      text = athanText || clockText;
    } else if (contentChoice === 'both_athan') {
      text = athanText ? `${clockText}  •  ${athanText}` : clockText;
    } else if (contentChoice === 'pomodoro') {
      text = pomoText;
    } else if (contentChoice === 'both') {
      text = `${clockText}  •  ${pomoText}`;
    } else if (contentChoice === 'clock') {
      text = clockText;
    } else {
      // 'auto' mode: tracker when running, else athan if enabled, else clock
      if (state.menuBarTracker) {
        if (state.pomo && state.pomo.isRunning) {
          text = pomoText;
        } else if (state.timer && state.timer.isRunning) {
          text = `⏳ ${formatTime(state.timer.remainingSeconds)}`;
        } else if (state.sw && state.sw.isRunning && dom.swMain) {
          text = `⏱️ ${dom.swMain.textContent}`;
        } else if (athanText && state.athanModeEnabled !== false) {
          text = athanText;
        } else {
          text = clockText;
        }
      } else {
        text = (athanText && state.athanModeEnabled !== false) ? athanText : clockText;
      }
    }

    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.updateMenuBar) {
      const payloadKey = `${text}|${nextPrayerCountdown}|${pomoTime}|${!!(state.pomo && state.pomo.isRunning)}|${state.pomo ? state.pomo.type : ''}|${state.pomo ? state.pomo.round : ''}|${nextPrayerName}|${nextPrayerTime}`;
      if (payloadKey === lastPostedMenuBarPayloadKey) return;
      lastPostedMenuBarPayloadKey = payloadKey;
      window.webkit.messageHandlers.updateMenuBar.postMessage({
        text: text,
        pomoRunning: !!(state.pomo && state.pomo.isRunning),
        pomoType: (state.pomo && state.pomo.type) || 'focus',
        pomoTime: pomoTime,
        pomoRound: (state.pomo && state.pomo.round) || 1,
        pomoMaxRounds: (state.pomo && state.pomo.maxRounds) || 4,
        activeTab: state.mode || 'clock',
        showSeconds: !!state.showSeconds,
        is24Hour: !!state.is24Hour,
        nextPrayerName: nextPrayerName,
        nextPrayerTime: nextPrayerTime,
        nextPrayerCountdown: nextPrayerCountdown
      });
    }
  }

  window.togglePomoStartPause = function() {
    if (state.pomo.isRunning) pausePomo();
    else startPomo();
  };

  window.startPomoBreak = function() {
    setPomoType('short');
    startPomo();
    showToast('Started Short Break');
  };

  window.startPomoLongBreak = function() {
    setPomoType('long');
    startPomo();
    showToast('Started Long Break');
  };

  window.startPomoFocus = function() {
    setPomoType('focus');
    startPomo();
    showToast('Started Focus Session');
  };

  window.skipPomoPhase = function() {
    if (dom.btnPomoSkip) dom.btnPomoSkip.click();
  };

  window.resetPomo = function() {
    if (dom.btnPomoReset) dom.btnPomoReset.click();
  };

  window.adjustPomodoroRounds = function(delta) {
    const cur = state.pomo.maxRounds || 4;
    setPomodoroRounds(cur + delta);
  };

  window.setMenuBarOption = function (enabled) {
    state.menuBarEnabled = !!enabled;
    if (dom.chkMenuBarEnabled) dom.chkMenuBarEnabled.checked = state.menuBarEnabled;
    if (dom.btnMenuBarToggle) dom.btnMenuBarToggle.classList.toggle('active', state.menuBarEnabled);
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.setMenuBarEnabled) {
      window.webkit.messageHandlers.setMenuBarEnabled.postMessage({ enabled: state.menuBarEnabled });
    }
    saveSettings();
  };

  // --- Persistent Session Engine (Everything Saves Across Tabs & Restarts) ---
  const SESSION_KEY = 'mac_studio_clock_session_v2';

  function saveSession() {
    try {
      const data = {
        activeMode: state.mode,
        timer: {
          isRunning: state.timer.isRunning,
          totalSeconds: state.timer.totalSeconds,
          remainingSeconds: state.timer.remainingSeconds,
          targetTime: state.timer.targetTime
        },
        sw: {
          isRunning: state.sw.isRunning,
          startTimeEpoch: state.sw.startTimeEpoch || 0,
          elapsedTime: state.sw.elapsedTime,
          laps: state.sw.laps
        },
        pomo: {
          isRunning: state.pomo.isRunning,
          type: state.pomo.type,
          round: state.pomo.round,
          maxRounds: state.pomo.maxRounds,
          autoStart: state.pomo.autoStart,
          durations: state.pomo.durations,
          remaining: state.pomo.remaining,
          targetTime: state.pomo.targetTime || 0
        }
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(data));
    } catch (e) {
      console.warn('Could not save session:', e);
    }
  }

  function restoreSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);

      // Restore Timer
      if (data.timer) {
        state.timer.totalSeconds = data.timer.totalSeconds || 300;
        if (data.timer.isRunning && data.timer.targetTime) {
          const now = Date.now();
          const rem = Math.max(0, Math.ceil((data.timer.targetTime - now) / 1000));
          state.timer.remainingSeconds = rem;
          if (rem > 0) {
            startTimer(true);
          } else {
            state.timer.remainingSeconds = 0;
            updateTimerUI();
            dom.timerStatus.textContent = 'FINISHED IN BACKGROUND';
          }
        } else {
          state.timer.remainingSeconds = data.timer.remainingSeconds !== undefined ? data.timer.remainingSeconds : state.timer.totalSeconds;
          updateTimerUI();
        }
      }

      // Restore Stopwatch
      if (data.sw) {
        state.sw.laps = data.sw.laps || [];
        state.sw.elapsedTime = data.sw.elapsedTime || 0;
        if (data.sw.isRunning && data.sw.startTimeEpoch) {
          const now = Date.now();
          state.sw.elapsedTime += (now - data.sw.startTimeEpoch);
          startStopwatch(true);
        } else {
          updateStopwatchUI(state.sw.elapsedTime);
        }
        renderLaps();
      }

      // Restore Pomodoro
      if (data.pomo) {
        state.pomo.type = data.pomo.type || 'focus';
        state.pomo.round = data.pomo.round || 1;
        if (data.pomo.maxRounds) state.pomo.maxRounds = data.pomo.maxRounds;
        if (data.pomo.autoStart !== undefined) state.pomo.autoStart = !!data.pomo.autoStart;
        if (data.pomo.durations) state.pomo.durations = Object.assign(state.pomo.durations, data.pomo.durations);
        if (data.pomo.isRunning && data.pomo.targetTime) {
          const now = Date.now();
          const rem = Math.max(0, Math.ceil((data.pomo.targetTime - now) / 1000));
          state.pomo.remaining = rem;
          if (rem > 0) {
            startPomo(true);
          } else {
            state.pomo.remaining = 0;
            updatePomoUI();
          }
        } else {
          state.pomo.remaining = data.pomo.remaining !== undefined ? data.pomo.remaining : state.pomo.durations[state.pomo.type];
          updatePomoUI();
        }
      }

      // Restore Active Mode Tab
      if (data.activeMode && dom.views[data.activeMode]) {
        window.switchTab(data.activeMode);
      }

      // Restore Media Session (Apple Music / Spotify style)
      try {
        const rawMedia = localStorage.getItem('chrono_media_session');
        if (rawMedia) {
          const mediaData = JSON.parse(rawMedia);
          if (mediaData.title && mediaData.title !== 'YouTube') {
            mediaPlaybackInfo.mediaTitle = mediaData.title;
          }
          if (mediaData.url) {
            mediaPlaybackInfo.mediaUrl = mediaData.url;
            if (dom.inputMediaUrl) dom.inputMediaUrl.value = mediaData.url;
          }
          if (typeof mediaData.currentTime === 'number') {
            mediaPlaybackInfo.currentTime = mediaData.currentTime;
          }
          if (dom.nowPlayingTitle && mediaPlaybackInfo.mediaTitle) {
            dom.nowPlayingTitle.textContent = mediaPlaybackInfo.mediaTitle;
          }
          if (dom.btnNowPlayingPlaypause) {
            dom.btnNowPlayingPlaypause.textContent = '▶ Play';
            isMediaCurrentlyPaused = true;
          }
          if (dom.mediaNowPlayingBar && state.showNowPlayingBar !== false) {
            dom.mediaNowPlayingBar.classList.remove('hide');
          }
          updateMediaChips();
        }
      } catch (err) {
        console.warn('Could not restore media session:', err);
      }
    } catch (e) {
      console.warn('Could not restore session:', e);
    }
  }

  // --- Background Refreshment & Heartbeat (Prevents WebKit drift or freeze) ---
  function refreshBackgroundState() {
    const now = Date.now();

    // 1. Sync Timer
    if (state.timer.isRunning && state.timer.targetTime) {
      const remaining = Math.max(0, Math.ceil((state.timer.targetTime - now) / 1000));
      state.timer.remainingSeconds = remaining;
      updateTimerUI();

      if (remaining <= 0) {
        clearInterval(state.timer.intervalId);
        state.timer.isRunning = false;
        dom.btnTimerStart.classList.remove('danger');
        dom.btnTimerStart.querySelector('span').textContent = 'Start';
        dom.timerStatus.textContent = 'TIME COMPLETED!';
        playAlertSound(state.timerSound || state.alarmSound);
        showToast('⏰ Timer completed in background!');

        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Timer Finished', { body: 'Your scheduled timer has ended.' });
        }
        saveSession();
      }
    }

    // 2. Sync Stopwatch
    if (state.sw.isRunning && state.sw.startTimeEpoch) {
      const current = state.sw.elapsedTime + (now - state.sw.startTimeEpoch);
      updateStopwatchUI(current);
    }

    // 3. Sync Pomodoro
    if (state.pomo.isRunning && state.pomo.targetTime) {
      const remaining = Math.max(0, Math.ceil((state.pomo.targetTime - now) / 1000));
      state.pomo.remaining = remaining;
      updatePomoUI();

      if (remaining <= 0) {
        clearInterval(state.pomo.intervalId);
        state.pomo.isRunning = false;
        playPomodoroRing();

        let noticeMsg = '';
        if (state.pomo.type === 'focus') {
          if (state.pomo.round >= state.pomo.maxRounds) {
            noticeMsg = `🎉 All ${state.pomo.maxRounds} rounds completed! Take a ${Math.round(state.pomo.durations.short / 60)}m break.`;
            state.pomo.round = 1;
            setPomoType('short');
          } else {
            noticeMsg = `🔔 Focus complete! Round ${state.pomo.round} finished. Take a ${Math.round(state.pomo.durations.short / 60)}m break.`;
            state.pomo.round++;
            setPomoType('short');
          }
        } else {
          noticeMsg = `☕ Break finished! Starting Round ${state.pomo.round} of ${state.pomo.maxRounds}.`;
          setPomoType('focus');
        }

        showToast(noticeMsg);
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification('Pomodoro Alert', { body: noticeMsg });
        }

        if (state.pomo.autoStart) {
          startPomo();
        }

        saveSession();
      }
    }
  }

  // --- Timer Engine ---
  const RING_CIRCUMFERENCE = 2 * Math.PI * 140;

  function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerUI() {
    const h = Math.floor(state.timer.remainingSeconds / 3600);
    const m = Math.floor((state.timer.remainingSeconds % 3600) / 60);
    const s = state.timer.remainingSeconds % 60;

    if (dom.timerDigitH && document.activeElement !== dom.timerDigitH) {
      dom.timerDigitH.value = String(h).padStart(2, '0');
    }
    if (dom.timerDigitM && document.activeElement !== dom.timerDigitM) {
      dom.timerDigitM.value = String(m).padStart(2, '0');
    }
    if (dom.timerDigitS && document.activeElement !== dom.timerDigitS) {
      dom.timerDigitS.value = String(s).padStart(2, '0');
    }

    if (dom.timerDisplay) {
      dom.timerDisplay.textContent = formatTime(state.timer.remainingSeconds);
    }
    const progress = state.timer.totalSeconds > 0
      ? (state.timer.remainingSeconds / state.timer.totalSeconds)
      : 0;
    const offset = RING_CIRCUMFERENCE * (1 - progress);
    dom.timerProgressBar.style.strokeDashoffset = offset;
  }

  function startTimer(isResuming = false) {
    if (state.timer.remainingSeconds <= 0) return;
    state.timer.isRunning = true;
    if (!isResuming || !state.timer.targetTime) {
      state.timer.targetTime = Date.now() + state.timer.remainingSeconds * 1000;
    }

    dom.btnTimerStart.classList.add('danger');
    dom.btnTimerStart.querySelector('span').textContent = 'Pause';
    dom.btnTimerReset.disabled = false;
    dom.timerStatus.textContent = 'COUNTING DOWN';

    getAudioContext();
    saveSession();

    clearInterval(state.timer.intervalId);
    refreshBackgroundState();
    state.timer.intervalId = setInterval(() => {
      refreshBackgroundState();
    }, 1000);
  }

  function pauseTimer() {
    state.timer.isRunning = false;
    clearInterval(state.timer.intervalId);
    dom.btnTimerStart.classList.remove('danger');
    dom.btnTimerStart.querySelector('span').textContent = 'Resume';
    dom.timerStatus.textContent = 'PAUSED';
    saveSession();
  }

  function resetTimer() {
    state.timer.isRunning = false;
    clearInterval(state.timer.intervalId);
    state.timer.remainingSeconds = state.timer.totalSeconds;
    state.timer.targetTime = null;
    dom.btnTimerStart.classList.remove('danger');
    dom.btnTimerStart.querySelector('span').textContent = 'Start';
    if (dom.btnTimerReset) dom.btnTimerReset.disabled = false;
    dom.timerStatus.textContent = 'READY';
    updateTimerUI();
    saveSession();
  }

  function setTimerDuration(seconds) {
    state.timer.totalSeconds = seconds;
    state.timer.remainingSeconds = seconds;
    resetTimer();
  }

  // --- Stopwatch Engine (Timestamp-based: zero drift) ---
  function updateStopwatchUI(elapsedMs) {
    const totalSec = Math.floor(elapsedMs / 1000);
    const ms = Math.floor((elapsedMs % 1000) / 10);
    const s = totalSec % 60;
    const m = Math.floor((totalSec / 60) % 60);
    const h = Math.floor(totalSec / 3600);

    const mainStr = (h > 0 ? `${String(h).padStart(2, '0')}:` : '') +
      `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    dom.swMain.textContent = mainStr;
    dom.swMs.textContent = '.' + String(ms).padStart(2, '0');
  }

  function runStopwatchLoop() {
    if (!state.sw.isRunning) return;
    const current = state.sw.elapsedTime + (Date.now() - state.sw.startTimeEpoch);
    updateStopwatchUI(current);
    state.sw.rafId = requestAnimationFrame(runStopwatchLoop);
  }

  function startStopwatch(isResuming = false) {
    state.sw.isRunning = true;
    if (!isResuming || !state.sw.startTimeEpoch) {
      state.sw.startTimeEpoch = Date.now();
    }
    dom.btnSwStart.classList.add('danger');
    dom.btnSwStart.querySelector('span').textContent = 'Stop';
    dom.btnSwLap.disabled = false;
    dom.btnSwReset.disabled = false;
    saveSession();
    runStopwatchLoop();
  }

  function stopStopwatch() {
    state.sw.isRunning = false;
    if (state.sw.startTimeEpoch) {
      state.sw.elapsedTime += (Date.now() - state.sw.startTimeEpoch);
      state.sw.startTimeEpoch = 0;
    }
    cancelAnimationFrame(state.sw.rafId);
    dom.btnSwStart.classList.remove('danger');
    dom.btnSwStart.querySelector('span').textContent = 'Start';
    if (dom.btnSwLap) dom.btnSwLap.disabled = false;
    saveSession();
  }

  function resetStopwatch() {
    state.sw.isRunning = false;
    cancelAnimationFrame(state.sw.rafId);
    state.sw.startTimeEpoch = 0;
    state.sw.elapsedTime = 0;
    state.sw.laps = [];
    dom.btnSwStart.classList.remove('danger');
    dom.btnSwStart.querySelector('span').textContent = 'Start';
    if (dom.btnSwLap) dom.btnSwLap.disabled = false;
    if (dom.btnSwReset) dom.btnSwReset.disabled = false;
    dom.lapsList.innerHTML = '';
    updateStopwatchUI(0);
    saveSession();
  }

  function renderLaps() {
    dom.lapsList.innerHTML = '';
    const laps = state.sw.laps;

    let minLap = Infinity, maxLap = -1;
    if (laps.length >= 2) {
      laps.forEach(l => {
        if (l.lapMs < minLap) minLap = l.lapMs;
        if (l.lapMs > maxLap) maxLap = l.lapMs;
      });
    }

    laps.forEach(lap => {
      const item = document.createElement('div');
      item.className = 'lap-item';
      if (laps.length >= 2) {
        if (lap.lapMs === minLap) item.classList.add('lap-fastest');
        if (lap.lapMs === maxLap) item.classList.add('lap-slowest');
      }

      const formatMs = ms => {
        const sec = Math.floor(ms / 1000);
        const sub = Math.floor((ms % 1000) / 10);
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(sub).padStart(2, '0')}`;
      };

      item.innerHTML = `
        <span>Lap ${lap.num}</span>
        <span>+${formatMs(lap.lapMs)}</span>
        <span>${formatMs(lap.totalMs)}</span>
      `;
      dom.lapsList.appendChild(item);
    });
  }

  function recordLap() {
    const currentTotal = state.sw.elapsedTime + (Date.now() - state.sw.startTimeEpoch);
    const lastTotal = state.sw.laps.length > 0 ? state.sw.laps[0].totalMs : 0;
    const lapDuration = currentTotal - lastTotal;

    const lapNum = state.sw.laps.length + 1;
    state.sw.laps.unshift({ num: lapNum, lapMs: lapDuration, totalMs: currentTotal });
    renderLaps();
    saveSession();
  }

  // --- Pomodoro Engine ---
  function formatDurationLabel(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0) return `${h}h`;
    return `${m}m`;
  }

  function updateViewsShortcutHint() {
    const kbdViews = document.getElementById('kbd-views-hint');
    if (!kbdViews) return;
    const athanOn = state.athanModeEnabled !== false;
    const pomoOn = state.pomoModeEnabled !== false;
    if (athanOn && pomoOn) {
      kbdViews.textContent = '⌘1..6';
    } else if (pomoOn && !athanOn) {
      kbdViews.textContent = '⌘1..5';
    } else if (!pomoOn && athanOn) {
      kbdViews.textContent = '⌘1..3, ⌘5..6';
    } else {
      kbdViews.textContent = '⌘1..3, ⌘5';
    }
  }

  function updatePomoUI() {
    // Mode visibility sync
    const isModeEnabled = state.pomoModeEnabled !== false;
    if (dom.chkPomoModeEnabled) dom.chkPomoModeEnabled.checked = isModeEnabled;
    if (dom.tabPomodoro) dom.tabPomodoro.classList.toggle('hide', !isModeEnabled);
    if (dom.pomoSettingsSubgroup) dom.pomoSettingsSubgroup.classList.toggle('hide', !isModeEnabled);

    updateViewsShortcutHint();

    if (!isModeEnabled) {
      if (state.mode === 'pomodoro') {
        window.switchTab('clock');
      }
      return;
    }

    const m = Math.floor(state.pomo.remaining / 60);
    const s = state.pomo.remaining % 60;
    if (dom.pomoDigitM && document.activeElement !== dom.pomoDigitM) {
      dom.pomoDigitM.value = String(m).padStart(2, '0');
    }
    if (dom.pomoDigitS && document.activeElement !== dom.pomoDigitS) {
      dom.pomoDigitS.value = String(s).padStart(2, '0');
    }
    if (dom.pomoTime) {
      dom.pomoTime.textContent = formatTime(state.pomo.remaining);
    }
    
    if (dom.pomoCurRound) dom.pomoCurRound.textContent = state.pomo.round;
    if (dom.pomoCurRoundInput && document.activeElement !== dom.pomoCurRoundInput) {
      dom.pomoCurRoundInput.value = state.pomo.round;
    }
    if (dom.pomoDirectRoundInput && document.activeElement !== dom.pomoDirectRoundInput) {
      dom.pomoDirectRoundInput.value = state.pomo.maxRounds;
    }
    if (dom.pomoRound) {
      dom.pomoRound.textContent = `Round ${state.pomo.round} / ${state.pomo.maxRounds}`;
    }

    if (dom.lblPomoFocus) dom.lblPomoFocus.textContent = formatDurationLabel(state.pomo.durations.focus);
    if (dom.lblPomoShort) dom.lblPomoShort.textContent = formatDurationLabel(state.pomo.durations.short);
    if (dom.pomoBadgeDuration) {
      dom.pomoBadgeDuration.textContent = formatDurationLabel(state.pomo.durations[state.pomo.type || 'focus']);
    }

    // Dynamic Quick Presets: Focus (15, 25, 30, 45, 50, 60) vs Short Break (5, 10, 15)
    if (dom.pomoQuickPresetsWrap) {
      const isShort = (state.pomo.type === 'short');
      if (dom.pomoPresetsTag) {
        dom.pomoPresetsTag.textContent = isShort ? 'Break:' : 'Focus:';
      }
      const presets = isShort ? [5, 10, 15] : [15, 25, 30, 45, 50, 60];
      const curDurationSec = state.pomo.durations[isShort ? 'short' : 'focus'] || (isShort ? 300 : 1500);
      const curMin = Math.round(curDurationSec / 60);

      const currentBtns = dom.pomoQuickPresetsWrap.querySelectorAll('.pomo-preset-btn');
      const renderedMins = Array.from(currentBtns).map(b => parseInt(b.dataset.min, 10));
      const needsRebuild = renderedMins.join(',') !== presets.join(',');

      if (needsRebuild) {
        dom.pomoQuickPresetsWrap.innerHTML = `
          <span class="pomo-presets-tag" id="pomo-presets-tag">${isShort ? 'Break:' : 'Focus:'}</span>
          ${presets.map(m => `<button class="pomo-preset-btn ${m === curMin ? 'active' : ''}" data-min="${m}">${m}m</button>`).join('')}
        `;
        dom.pomoPresetsTag = document.getElementById('pomo-presets-tag');
        dom.pomoQuickPresets = dom.pomoQuickPresetsWrap.querySelectorAll('.pomo-preset-btn');
        dom.pomoQuickPresets.forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            const min = parseInt(btn.dataset.min, 10);
            if (!min) return;
            if (state.pomo.type === 'short') {
              setPomodoroShortDuration(min);
            } else {
              setPomodoroFocusDuration(min);
            }
          });
        });
      } else {
        currentBtns.forEach(btn => {
          const m = parseInt(btn.dataset.min, 10);
          btn.classList.toggle('active', m === curMin);
        });
      }
    }

    // Apple Clock Style Session Completion Time Badge
    if (dom.pomoEndTimeVal) {
      const now = Date.now();
      const targetEpoch = (state.pomo.isRunning && state.pomo.targetTime)
        ? state.pomo.targetTime
        : (now + state.pomo.remaining * 1000);
      const targetDate = new Date(targetEpoch);
      let hours = targetDate.getHours();
      const minutes = String(targetDate.getMinutes()).padStart(2, '0');
      let timeStr = '';
      if (state.is24Hour) {
        timeStr = `${String(hours).padStart(2, '0')}:${minutes}`;
      } else {
        const ampm = hours >= 12 ? 'PM' : 'AM';
        hours = hours % 12 || 12;
        timeStr = `${hours}:${minutes} ${ampm}`;
      }
      dom.pomoEndTimeVal.textContent = state.pomo.isRunning ? `Ends at ${timeStr}` : `Ends at ${timeStr}`;
      if (dom.pomoEndTimeBadge) {
        dom.pomoEndTimeBadge.classList.toggle('is-running', !!state.pomo.isRunning);
      }
    }

    if (dom.headerPomoTimer) {
      dom.headerPomoTimer.textContent = formatTime(state.pomo.remaining);
    }

    if (dom.pomoAutoStatus) {
      dom.pomoAutoStatus.textContent = state.pomo.autoStart ? 'Auto: ON' : 'Auto: OFF';
      dom.pomoAutoStatus.classList.toggle('active', !!state.pomo.autoStart);
    }

    // Populate sound controls
    if (dom.chkPomoSoundEnabled) dom.chkPomoSoundEnabled.checked = state.pomoSoundEnabled !== false;
    const curSound = state.pomoSound || 'bell';
    if (dom.selectPomoSound) dom.selectPomoSound.value = curSound;
    if (dom.selectDrawerPomoSound) dom.selectDrawerPomoSound.value = curSound;
    if (dom.pomoModalSelectSound) dom.pomoModalSelectSound.value = curSound;

    const curTick = state.pomoTick || 'none';
    if (dom.selectPomoTick) dom.selectPomoTick.value = curTick;
    if (dom.pomoModalSelectTick) dom.pomoModalSelectTick.value = curTick;

    // Populate custom configuration card inputs if not active element
    if (dom.pomoInputFocusH && document.activeElement !== dom.pomoInputFocusH) {
      dom.pomoInputFocusH.value = Math.floor(state.pomo.durations.focus / 3600);
    }
    if (dom.pomoInputFocusM && document.activeElement !== dom.pomoInputFocusM) {
      dom.pomoInputFocusM.value = Math.floor((state.pomo.durations.focus % 3600) / 60);
    }
    if (dom.pomoInputShortH && document.activeElement !== dom.pomoInputShortH) {
      dom.pomoInputShortH.value = Math.floor(state.pomo.durations.short / 3600);
    }
    if (dom.pomoInputShortM && document.activeElement !== dom.pomoInputShortM) {
      dom.pomoInputShortM.value = Math.floor((state.pomo.durations.short % 3600) / 60);
    }
    if (dom.pomoInputLongH && document.activeElement !== dom.pomoInputLongH) {
      dom.pomoInputLongH.value = Math.floor(state.pomo.durations.long / 3600);
    }
    if (dom.pomoInputLongM && document.activeElement !== dom.pomoInputLongM) {
      dom.pomoInputLongM.value = Math.floor((state.pomo.durations.long % 3600) / 60);
    }
    if (dom.pomoInputRounds && document.activeElement !== dom.pomoInputRounds) {
      dom.pomoInputRounds.value = state.pomo.maxRounds;
    }
    if (dom.chkPomoAuto) {
      dom.chkPomoAuto.checked = !!state.pomo.autoStart;
    }

    if (dom.sliderDrawerPomoFocus) {
      dom.sliderDrawerPomoFocus.value = Math.round(state.pomo.durations.focus / 60);
      if (dom.valDrawerFocus) dom.valDrawerFocus.textContent = Math.round(state.pomo.durations.focus / 60);
    }
    if (dom.sliderDrawerPomoShort) {
      dom.sliderDrawerPomoShort.value = Math.round(state.pomo.durations.short / 60);
      if (dom.valDrawerShort) dom.valDrawerShort.textContent = Math.round(state.pomo.durations.short / 60);
    }
    if (dom.sliderDrawerPomoLong) {
      dom.sliderDrawerPomoLong.value = Math.round(state.pomo.durations.long / 60);
      if (dom.valDrawerLong) dom.valDrawerLong.textContent = Math.round(state.pomo.durations.long / 60);
    }
    if (dom.sliderDrawerPomoRounds) {
      dom.sliderDrawerPomoRounds.value = Math.min(50, state.pomo.maxRounds);
    }
    if (dom.valDrawerRounds) {
      dom.valDrawerRounds.textContent = state.pomo.maxRounds;
    }
    if (dom.inputDrawerPomoRounds && document.activeElement !== dom.inputDrawerPomoRounds) {
      dom.inputDrawerPomoRounds.value = state.pomo.maxRounds;
    }
    if (dom.chkDrawerPomoAuto) {
      dom.chkDrawerPomoAuto.checked = !!state.pomo.autoStart;
    }

    // Floating Pomodoro Widget UI Update (exact copy of floating clock)
    if (dom.floatingPomoWidget) {
      if (state.floatingPomoEnabled && !isPipActive) {
        dom.floatingPomoWidget.classList.remove('hide');
        if (dom.floatingPomoTime) {
          dom.floatingPomoTime.textContent = formatTime(state.pomo.remaining);
        }
      } else {
        dom.floatingPomoWidget.classList.add('hide');
      }
    }

    updateTopbarPopoverUI();
    updateMenuBarStatus();
  }

  function updateTopbarPopoverUI() {
    if (!dom.topbarPomoPopover) return;
    const isRunning = !!state.pomo.isRunning;
    const type = state.pomo.type || 'focus';
    const remaining = state.pomo.remaining;

    if (dom.popLiveTime) {
      dom.popLiveTime.textContent = formatTime(remaining);
    }
    if (dom.popPhaseName) {
      dom.popPhaseName.textContent = type === 'focus' ? 'Focus Session' : (type === 'short' ? 'Short Break' : 'Long Break');
    }
    if (dom.popPhaseDot) {
      dom.popPhaseDot.className = `pop-dot ${type !== 'focus' ? 'break' : ''}`;
    }

    if (dom.btnPopStartPause) {
      dom.btnPopStartPause.classList.toggle('running', isRunning);
      if (isRunning) {
        if (dom.popStartIcon) dom.popStartIcon.textContent = '⏸';
        if (dom.lblPopStartPause) dom.lblPopStartPause.textContent = 'Pause';
      } else {
        if (dom.popStartIcon) dom.popStartIcon.textContent = '▶';
        if (dom.lblPopStartPause) {
          dom.lblPopStartPause.textContent = type === 'focus' ? 'Start Focus' : 'Resume Break';
        }
      }
    }

    if (dom.lblPopBreak) {
      dom.lblPopBreak.textContent = type === 'focus' ? 'Start Break' : 'Start Focus';
    }

    if (dom.popRoundIndicator) {
      dom.popRoundIndicator.textContent = `Round ${state.pomo.round} of ${state.pomo.maxRounds}`;
    }
    if (dom.popRoundChips) {
      dom.popRoundChips.forEach(chip => {
        const r = parseInt(chip.dataset.rounds, 10);
        chip.classList.toggle('active', r === state.pomo.maxRounds);
      });
    }

    if (dom.chkPopMenubarSync) {
      dom.chkPopMenubarSync.checked = !!state.menuBarEnabled;
    }
  }

  function setPomodoroRounds(rounds) {
    const clamped = Math.max(1, Math.min(999, parseInt(rounds, 10) || 4));
    state.pomo.maxRounds = clamped;
    state.pomoMaxRounds = clamped;
    if (state.pomo.round > clamped) state.pomo.round = clamped;
    updatePomoUI();
    saveSettings();
    saveSession();
    showToast(`Pomodoro set to ${clamped} total rounds`);
  }
  window.setPomodoroRounds = setPomodoroRounds;
  window.setPomoType = setPomoType;
  window.startPomo = startPomo;
  window.pausePomo = pausePomo;

  function setPomodoroFocusDuration(minutes) {
    const min = parseInt(minutes, 10);
    if (!min) return;
    state.pomo.durations.focus = min * 60;
    state.pomoFocusMins = min;
    state.pomoFocusSec = min * 60;
    if (state.pomo.type !== 'focus') {
      state.pomo.type = 'focus';
      dom.pomoModes.forEach(b => {
        b.classList.toggle('active', b.dataset.pomo === 'focus');
      });
    }
    state.pomo.remaining = min * 60;
    if (state.pomo.isRunning) {
      state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
    }
    updatePomoUI();
    updateMenuBarStatus();
    saveSettings();
    saveSession();
    showToast(`Focus Timer: ${min} minutes`);
  }
  window.setPomodoroFocusDuration = setPomodoroFocusDuration;

  function setPomodoroShortDuration(minutes) {
    const min = parseInt(minutes, 10);
    if (!min) return;
    state.pomo.durations.short = min * 60;
    state.pomoShortMins = min;
    state.pomoShortSec = min * 60;
    if (state.pomo.type !== 'short') {
      state.pomo.type = 'short';
      dom.pomoModes.forEach(b => {
        b.classList.toggle('active', b.dataset.pomo === 'short');
      });
    }
    state.pomo.remaining = min * 60;
    if (state.pomo.isRunning) {
      state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
    }
    updatePomoUI();
    updateMenuBarStatus();
    saveSettings();
    saveSession();
    showToast(`Short Break: ${min} minutes`);
  }
  window.setPomodoroShortDuration = setPomodoroShortDuration;

  function applyCustomPomodoro(focusSec, shortSec, longSec, rounds, autoStart) {
    const f = Math.max(10, Math.min(86400, parseInt(focusSec, 10) || 1500));
    const s = Math.max(10, Math.min(86400, parseInt(shortSec, 10) || 300));
    const l = Math.max(10, Math.min(86400, parseInt(longSec, 10) || 300));
    const r = Math.max(1, Math.min(999, parseInt(rounds, 10) || 4));

    state.pomo.durations.focus = f;
    state.pomo.durations.short = s;
    state.pomo.durations.long = l;
    state.pomo.maxRounds = r;
    state.pomo.autoStart = !!autoStart;

    state.pomoFocusSec = f;
    state.pomoShortSec = s;
    state.pomoLongSec = l;
    state.pomoFocusMins = Math.round(f / 60);
    state.pomoShortMins = Math.round(s / 60);
    state.pomoLongMins = Math.round(l / 60);
    state.pomoMaxRounds = r;
    state.pomoAutoStart = !!autoStart;

    state.pomo.remaining = state.pomo.durations[state.pomo.type];
    if (state.pomo.isRunning) {
      state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
    }

    updatePomoUI();
    updateMenuBarStatus();
    saveSettings();
    saveSession();
  }

  function setPomoType(type) {
    if (type === 'long') type = 'short';
    state.pomo.type = type;
    state.pomo.remaining = state.pomo.durations[type] || (type === 'short' ? 300 : 1500);
    clearInterval(state.pomo.intervalId);
    state.pomo.isRunning = false;
    state.pomo.targetTime = null;
    dom.btnPomoStart.classList.remove('danger');
    const label = type === 'focus' ? 'Focus' : 'Short Break';
    dom.btnPomoStart.querySelector('span').textContent = `Start ${label}`;

    dom.pomoModes.forEach(b => {
      b.classList.toggle('active', b.dataset.pomo === type);
    });
    updatePomoUI();
    saveSession();
  }

  function startPomo(isResuming = false) {
    state.pomo.isRunning = true;
    if (!isResuming || !state.pomo.targetTime) {
      state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
    }
    dom.btnPomoStart.classList.add('danger');
    dom.btnPomoStart.querySelector('span').textContent = 'Pause';
    getAudioContext();
    updateMenuBarStatus();
    saveSession();

    clearInterval(state.pomo.intervalId);
    refreshBackgroundState();
    state.pomo.intervalId = setInterval(() => {
      refreshBackgroundState();
    }, 1000);
  }

  function pausePomo() {
    state.pomo.isRunning = false;
    clearInterval(state.pomo.intervalId);
    dom.btnPomoStart.classList.remove('danger');
    const label = state.pomo.type === 'focus' ? 'Focus' : 'Break';
    dom.btnPomoStart.querySelector('span').textContent = `Resume ${label}`;
    updateMenuBarStatus();
    saveSession();
  }

  // --- Alarms Engine ---
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function renderAlarmsList() {
    dom.alarmsList.innerHTML = '';
    if (state.alarms.length === 0) {
      dom.alarmsList.innerHTML = '<div style="text-align:center; padding: 40px; color: var(--text-secondary);">No alarms set. Click "Add Alarm" above!</div>';
      return;
    }

    const soundLabels = {
      bell: '🔔 Tibetan Bell',
      chime: '🎵 Melodic Arpeggio',
      digital: '📟 Digital Ring',
      scifi: '⚡ Cyberpunk Pulse',
      radar: '📡 Radar Alert',
      none: '🔇 Silent'
    };

    state.alarms.forEach(alarm => {
      const item = document.createElement('div');
      item.className = 'alarm-item';

      const daysLabel = alarm.days.length === 7
        ? 'Every day'
        : alarm.days.length === 5 && !alarm.days.includes(0) && !alarm.days.includes(6)
        ? 'Weekdays'
        : alarm.days.length === 2 && alarm.days.includes(0) && alarm.days.includes(6)
        ? 'Weekends'
        : alarm.days.map(d => DAY_NAMES[d]).join(', ') || 'Once';

      const sndKey = alarm.sound || state.alarmSound || 'chime';
      const sndLabel = soundLabels[sndKey] || sndKey;

      item.innerHTML = `
        <div class="alarm-info">
          <div class="alarm-time-text">${alarm.time}</div>
          <div class="alarm-meta-text">
            ${alarm.label || 'Alarm'} • ${daysLabel}
            <span class="alarm-sound-tag" title="Alarm Chime">${sndLabel}</span>
          </div>
        </div>
        <div class="alarm-actions">
          <button class="btn-audio-test btn-test-alarm-item" data-sound="${sndKey}" title="Test Sound" style="padding: 4px 8px;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
          </button>
          <label class="toggle-row">
            <input type="checkbox" class="alarm-toggle" data-id="${alarm.id}" ${alarm.enabled ? 'checked' : ''}>
            <span class="switch-ui"></span>
          </label>
          <button class="btn-delete-alarm" data-id="${alarm.id}" title="Delete Alarm">&times;</button>
        </div>
      `;
      dom.alarmsList.appendChild(item);
    });

    // Attach listeners
    dom.alarmsList.querySelectorAll('.btn-test-alarm-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        getAudioContext();
        const snd = btn.dataset.sound || 'chime';
        playAlertSound(snd);
      });
    });

    dom.alarmsList.querySelectorAll('.alarm-toggle').forEach(chk => {
      chk.addEventListener('change', (e) => {
        const id = e.target.dataset.id;
        const alarm = state.alarms.find(a => a.id === id);
        if (alarm) {
          alarm.enabled = e.target.checked;
          saveSettings();
        }
      });
    });

    dom.alarmsList.querySelectorAll('.btn-delete-alarm').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = e.target.dataset.id;
        state.alarms = state.alarms.filter(a => a.id !== id);
        saveSettings();
        renderAlarmsList();
        showToast('Alarm removed');
      });
    });
  }

  function checkAlarms(now) {
    const curH = String(now.getHours()).padStart(2, '0');
    const curM = String(now.getMinutes()).padStart(2, '0');
    const curTimeStr = `${curH}:${curM}`;
    const curDay = now.getDay();

    state.alarms.forEach(alarm => {
      if (alarm.enabled && alarm.time === curTimeStr) {
        if (alarm.days.length === 0 || alarm.days.includes(curDay)) {
          triggerAlarm(alarm);
        }
      }
    });
  }

  function triggerAlarm(alarm) {
    state.activeRingingAlarm = alarm;
    dom.ringingAlarmTime.textContent = alarm.time;
    dom.ringingAlarmLabel.textContent = alarm.label || 'Alarm Alert';
    dom.alarmRingingModal.classList.remove('hide');

    const soundToPlay = alarm.sound || state.alarmSound || 'chime';
    playAlertSound(soundToPlay);
    clearInterval(state.alarmRingingInterval);
    state.alarmRingingInterval = setInterval(() => {
      playAlertSound(soundToPlay);
    }, 2800);

    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`⏰ Alarm: ${alarm.time}`, { body: alarm.label || 'Wake up!' });
    }
  }

  function dismissRingingAlarm() {
    clearInterval(state.alarmRingingInterval);
    dom.alarmRingingModal.classList.add('hide');
    state.activeRingingAlarm = null;
    showToast('Alarm dismissed');
  }

  function snoozeRingingAlarm() {
    clearInterval(state.alarmRingingInterval);
    dom.alarmRingingModal.classList.add('hide');

    const now = new Date(Date.now() + 5 * 60 * 1000);
    const snoozeH = String(now.getHours()).padStart(2, '0');
    const snoozeM = String(now.getMinutes()).padStart(2, '0');
    const snoozeTimeStr = `${snoozeH}:${snoozeM}`;

    state.alarms.push({
      id: 'snooze_' + Date.now(),
      time: snoozeTimeStr,
      label: `Snoozed: ${state.activeRingingAlarm ? state.activeRingingAlarm.label : 'Alarm'}`,
      days: [],
      enabled: true
    });
    renderAlarmsList();
    showToast(`Snoozed for 5 minutes (until ${snoozeTimeStr})`);
  }

  // --- Islamic Prayer Times & Athan Engine ---
  let todayPrayerCache = null;
  let todayPrayerCacheDate = null;
  let tomorrowPrayerCache = null;

  function getCachedPrayers(date) {
    const dateStr = date.toDateString();
    if (todayPrayerCacheDate !== dateStr) {
      todayPrayerCacheDate = dateStr;
      const cityParam = (state.athanCity === 'custom' && state.athanCustomLocation) 
        ? state.athanCustomLocation 
        : (state.athanCity || 'Irbid');
      todayPrayerCache = window.AthanEngine ? window.AthanEngine.getPrayersForDate(date, cityParam, {
        fajr: 0,
        dhuhr: 0,
        asr: 0,
        maghrib: state.athanMaghribOffset !== undefined ? state.athanMaghribOffset : 5,
        isha: 0
      }) : null;

      const tomorrow = new Date(date);
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrowPrayerCache = window.AthanEngine ? window.AthanEngine.getPrayersForDate(tomorrow, cityParam, {
        fajr: 0,
        dhuhr: 0,
        asr: 0,
        maghrib: state.athanMaghribOffset !== undefined ? state.athanMaghribOffset : 5,
        isha: 0
      }) : null;
    }
    return { today: todayPrayerCache, tomorrow: tomorrowPrayerCache };
  }

  function updateAthanUI() {
    // Athan Mode Enable / Disable Visibility Sync
    const isModeEnabled = state.athanModeEnabled !== false;
    if (dom.chkAthanModeEnabled) dom.chkAthanModeEnabled.checked = isModeEnabled;
    if (dom.tabAthan) dom.tabAthan.classList.toggle('hide', !isModeEnabled);
    if (dom.btnAthanPill) dom.btnAthanPill.classList.toggle('hide', !isModeEnabled);
    if (dom.athanSettingsSubgroup) dom.athanSettingsSubgroup.classList.toggle('hide', !isModeEnabled);

    updateViewsShortcutHint();

    if (!isModeEnabled) {
      if (state.mode === 'athan') {
        window.switchTab('clock');
      }
      return;
    }

    if (!window.AthanEngine) return;
    const now = new Date();
    const { today } = getCachedPrayers(now);
    if (!today) return;

    // City Title & Method Badge
    if (dom.athanCurrentCity) {
      if (state.athanCity === 'custom' && state.athanCustomLocation) {
        const c = state.athanCustomLocation;
        dom.athanCurrentCity.textContent = `${c.city || 'Detected City'}${c.country ? ', ' + c.country : ''}`;
      } else {
        const cInfo = (window.AthanEngine && window.AthanEngine.CITIES) ? window.AthanEngine.CITIES[state.athanCity] : null;
        if (cInfo) {
          dom.athanCurrentCity.textContent = `${cInfo.nameEn}, ${cInfo.country} · ${cInfo.nameAr}، ${cInfo.countryAr || ''}`;
        } else {
          dom.athanCurrentCity.textContent = `${state.athanCity || 'Irbid'}, Jordan`;
        }
      }
    }

    if (dom.athanMethodBadge) {
      if (today.isOfficialAwqaf) {
        dom.athanMethodBadge.textContent = '✓ Official Awqaf Sync';
        dom.athanMethodBadge.title = 'Official Awqaf Calendar of Jordan (2026)';
      } else if (state.athanCustomLocation) {
        dom.athanMethodBadge.textContent = '✓ GPS Synced';
        dom.athanMethodBadge.title = `High-precision calculation for ${state.athanCustomLocation.city || 'your location'}`;
      } else {
        dom.athanMethodBadge.textContent = '✓ Astronomical Sync';
        dom.athanMethodBadge.title = 'High-Precision Astronomical Calculation';
      }
    }

    // Hijri & Gregorian Dates
    if (dom.athanHijriDate) {
      const hijri = AthanEngine.getHijriDateString(now);
      dom.athanHijriDate.textContent = `${hijri.ar} (${hijri.en})`;
    }
    if (dom.athanGregorianDate) {
      const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
      dom.athanGregorianDate.textContent = now.toLocaleDateString('en-US', options);
    }

    // Prayer Times display on cards
    if (dom.timeFajr) dom.timeFajr.textContent = AthanEngine.formatTimeDisplay(today.fajr, state.is24Hour);
    if (dom.timeSunrise) dom.timeSunrise.textContent = AthanEngine.formatTimeDisplay(today.sunrise, state.is24Hour);
    if (dom.timeDhuhr) dom.timeDhuhr.textContent = AthanEngine.formatTimeDisplay(today.dhuhr, state.is24Hour);
    if (dom.timeAsr) dom.timeAsr.textContent = AthanEngine.formatTimeDisplay(today.asr, state.is24Hour);
    if (dom.timeMaghrib) dom.timeMaghrib.textContent = AthanEngine.formatTimeDisplay(today.maghrib, state.is24Hour);
    if (dom.timeIsha) dom.timeIsha.textContent = AthanEngine.formatTimeDisplay(today.isha, state.is24Hour);

    // Bell toggle states
    if (dom.prayerBellToggles) {
      dom.prayerBellToggles.forEach(btn => {
        const pKey = btn.dataset.prayer;
        const isActive = state.athanActivePrayers && state.athanActivePrayers[pKey] !== false;
        btn.classList.toggle('active', isActive);
        btn.textContent = isActive ? '🔔' : '🔕';
      });
    }

    // Settings elements sync
    if (dom.chkAthanEnabled) dom.chkAthanEnabled.checked = !!state.athanEnabled;
    if (dom.selectAthanCity) dom.selectAthanCity.value = state.athanCity || 'Irbid';
    if (dom.selectAthanAudioType) dom.selectAthanAudioType.value = state.athanSoundType || 'full';
    if (dom.sliderMaghribOffset) dom.sliderMaghribOffset.value = state.athanMaghribOffset !== undefined ? state.athanMaghribOffset : 5;
    if (dom.valMaghribOffset) dom.valMaghribOffset.textContent = (state.athanMaghribOffset >= 0 ? '+' : '') + state.athanMaghribOffset + ' min';

    // Instantly refresh hero countdown & prayer highlight
    updateAthanTicker(now);
  }

  function updateAthanTicker(now) {
    if (!now) now = new Date();
    if (!window.AthanEngine || state.athanModeEnabled === false) {
      if (dom.lblNextPrayer) dom.lblNextPrayer.textContent = '';
      return;
    }
    const { today, tomorrow } = getCachedPrayers(now);
    if (!today) return;

    const next = AthanEngine.getNextPrayer(now, today, tomorrow);
    if (!next) return;

    const countdownStr = AthanEngine.formatCountdown(next.diffSeconds);

    // 1. Update top bar countdown pill (100% synchronized with countdown & menu bar)
    if (dom.lblNextPrayer) {
      if (next.diffSeconds <= 0) {
        dom.lblNextPrayer.textContent = `${next.nameEn} Now`;
      } else if (state.showSeconds) {
        dom.lblNextPrayer.textContent = `${next.nameEn} in ${countdownStr}`;
      } else {
        const mLeft = Math.ceil(next.diffSeconds / 60);
        const countStr = mLeft > 60 ? `${Math.floor(mLeft / 60)}h ${mLeft % 60}m` : `${mLeft}m`;
        dom.lblNextPrayer.textContent = `${next.nameEn} in ${countStr}`;
      }
    }

    // 2. If in Athan view, update countdown & highlighted card
    if (state.mode === 'athan') {
      if (dom.athanHeroPrayerAr) dom.athanHeroPrayerAr.textContent = next.nameAr;
      if (dom.athanHeroPrayerEn) dom.athanHeroPrayerEn.textContent = next.nameEn;
      if (dom.athanHeroTime) dom.athanHeroTime.textContent = AthanEngine.formatTimeDisplay(next.time, state.is24Hour);
      if (dom.athanHeroCountdown) dom.athanHeroCountdown.textContent = countdownStr;

      if (dom.prayerCards) {
        dom.prayerCards.forEach(c => {
          c.classList.toggle('active-next', c.dataset.prayer === next.key);
        });
      }
    }

    // 3. Check Prayer Time Trigger
    checkAthanPrayerTrigger(now, today);
  }

  function checkAthanPrayerTrigger(now, today) {
    if (!state.athanEnabled || state.athanSoundType === 'mute') return;
    const currentH = now.getHours();
    const currentM = now.getMinutes();
    const currentS = now.getSeconds();

    // Check during the first 3 seconds of the minute
    if (currentS > 3) return;

    const prayerKeys = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    for (const key of prayerKeys) {
      const pTime = today[key];
      if (pTime && pTime.getHours() === currentH && pTime.getMinutes() === currentM) {
        const triggerId = `${now.toDateString()}_${key}_${currentH}:${currentM}`;
        if (state.athanLastTriggeredKey !== triggerId) {
          state.athanLastTriggeredKey = triggerId;
          const isBellActive = state.athanActivePrayers && state.athanActivePrayers[key] !== false;
          if (isBellActive) {
            triggerAthanAlert(key);
          }
        }
        break;
      }
    }
  }

  function triggerAthanAlert(prayerKey) {
    const prayerObj = AthanEngine.PRAYER_NAMES.find(p => p.key === prayerKey) || { en: prayerKey, ar: prayerKey };
    const cityName = state.athanCity === 'Irbid' ? 'إربد (Irbid)' : 'عمان (Amman)';

    // Play Authentic Mecca Athan Audio
    AthanEngine.playAthan(prayerKey, state.athanSoundType);

    // Auto-pause any background media playback during Athan call
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
      window.webkit.messageHandlers.mediaNav.postMessage({ action: 'pause' });
    }

    // Show HUD banner
    if (dom.athanPlayingBanner) {
      if (dom.athanBannerTitle) dom.athanBannerTitle.textContent = `حان الآن موعد أذان ${prayerObj.ar}`;
      if (dom.athanBannerSub) dom.athanBannerSub.textContent = `It is now time for ${prayerObj.en} prayer (${cityName})`;
      dom.athanPlayingBanner.classList.remove('hide');
    }

    // Native Notification
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(`أذان ${prayerObj.ar} · ${prayerObj.en} Prayer`, {
          body: `حان الآن موعد أذان ${prayerObj.ar} حسب التوقيت المحلي لمدينة ${cityName}`,
          silent: true
        });
      } catch (e) {}
    }

    showToast(`🕌 حان الآن موعد أذان ${prayerObj.ar} (${prayerObj.en})`);
  }

  window.onAthanPlaybackStateChange = function(playing, prayerKey) {
    state.athanPlaying = playing;
    if (dom.athanPlayingBanner) {
      dom.athanPlayingBanner.classList.toggle('hide', !playing);
    }
    if (dom.btnHeroStopAthan) {
      dom.btnHeroStopAthan.classList.toggle('hide', !playing);
    }
    if (dom.btnTestMeccaAthan) {
      const lbl = dom.btnTestMeccaAthan.querySelector('#lbl-test-athan') || dom.btnTestMeccaAthan;
      lbl.textContent = playing ? 'Athan Playing...' : 'Play Mecca Athan';
    }
  };

  function testAthanSound() {
    if (AthanEngine.isPlaying) {
      AthanEngine.stopAthan();
      showToast('Athan Audio Stopped');
    } else {
      AthanEngine.playAthan('maghrib', state.athanSoundType);
      showToast('Playing Authentic Mecca Athan (أذان مكة المكرمة)...');
    }
  }

  function stopAthanAudio() {
    AthanEngine.stopAthan();
    showToast('Athan Stopped');
  }

  function initAthan() {
    if (dom.btnAthanPill) {
      dom.btnAthanPill.addEventListener('click', (e) => {
        e.preventDefault();
        window.switchTab('athan');
      });
    }

    if (dom.btnTestMeccaAthan) {
      dom.btnTestMeccaAthan.addEventListener('click', (e) => {
        e.preventDefault();
        testAthanSound();
      });
    }

    if (dom.btnTestAthanSettings) {
      dom.btnTestAthanSettings.addEventListener('click', (e) => {
        e.preventDefault();
        testAthanSound();
      });
    }

    if (dom.btnHeroStopAthan) {
      dom.btnHeroStopAthan.addEventListener('click', (e) => {
        e.preventDefault();
        stopAthanAudio();
      });
    }

    if (dom.btnStopAthan) {
      dom.btnStopAthan.addEventListener('click', (e) => {
        e.preventDefault();
        stopAthanAudio();
      });
    }

    if (dom.prayerBellToggles) {
      dom.prayerBellToggles.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const pKey = btn.dataset.prayer;
          if (!state.athanActivePrayers) state.athanActivePrayers = {};
          const isNowActive = state.athanActivePrayers[pKey] === false;
          state.athanActivePrayers[pKey] = isNowActive;
          btn.classList.toggle('active', isNowActive);
          btn.textContent = isNowActive ? '🔔' : '🔕';
          saveSettings();
          const pObj = AthanEngine.PRAYER_NAMES.find(p => p.key === pKey);
          showToast(`${pObj ? pObj.en : pKey} Athan Alert: ${isNowActive ? 'ON' : 'OFF'}`);
        });
      });
    }

    function selectCity(cityKey, customLoc = null) {
      state.athanCity = cityKey;
      state.athanCustomLocation = customLoc;
      todayPrayerCacheDate = null;
      saveSettings();
      updateAthanUI();
      updateAthanTicker(new Date());
      closeCityPickerModal();
      const c = window.AthanEngine && window.AthanEngine.CITIES ? window.AthanEngine.CITIES[cityKey] : null;
      const name = c ? `${c.nameEn} (${c.nameAr})` : (customLoc ? (customLoc.city || 'Detected Location') : cityKey);
      showToast(`📍 City changed to: ${name}`);
    }

    function openCityPickerModal() {
      if (!dom.modalCityPicker) return;
      renderCityPickerList('');
      dom.modalCityPicker.classList.remove('hide');
      if (dom.inputCitySearch) {
        dom.inputCitySearch.value = '';
        setTimeout(() => dom.inputCitySearch.focus(), 100);
      }
    }

    function closeCityPickerModal() {
      if (dom.modalCityPicker) {
        dom.modalCityPicker.classList.add('hide');
      }
    }

    function renderCityPickerList(searchFilter = '') {
      if (!dom.cityPickerList || !window.AthanEngine || !window.AthanEngine.CITIES) return;
      const q = searchFilter.trim().toLowerCase();
      const cities = window.AthanEngine.CITIES;
      const groups = [
        { id: 'jordan', title: '🇯🇴 Jordan Governorates · محافظات الأردن' },
        { id: 'me', title: '🕌 Middle East & Islamic World · الشرق الأوسط والعالم الإسلامي' },
        { id: 'world', title: '🌍 International Cities · مدن عالمية' }
      ];

      let html = '';
      for (const group of groups) {
        const matching = Object.values(cities).filter(c => {
          if (c.group !== group.id) return false;
          if (!q) return true;
          return (
            c.nameEn.toLowerCase().includes(q) ||
            c.nameAr.toLowerCase().includes(q) ||
            c.country.toLowerCase().includes(q) ||
            (c.countryAr && c.countryAr.toLowerCase().includes(q))
          );
        });

        if (matching.length > 0) {
          html += `<div class="city-picker-group-title">${group.title}</div>`;
          for (const c of matching) {
            const isActive = state.athanCity === c.key && !state.athanCustomLocation;
            const badgeHtml = c.isAwqaf 
              ? `<span class="city-item-badge">Official Awqaf 2026</span>` 
              : `<span class="city-item-country">${c.country}</span>`;

            html += `
              <div class="city-picker-item ${isActive ? 'active' : ''}" data-city-key="${c.key}">
                <div class="city-item-main">
                  <div class="city-item-names">
                    <span>${c.nameEn}</span>
                    <span class="city-item-ar">${c.nameAr}</span>
                  </div>
                  <div class="city-item-country">${c.country} · ${c.countryAr || ''}</div>
                </div>
                <div class="city-item-side">
                  ${badgeHtml}
                </div>
              </div>
            `;
          }
        }
      }

      if (!html) {
        html = `<div style="text-align: center; padding: 25px; color: var(--text-secondary); font-size: 0.88rem;">No matching cities found for "${searchFilter}". Try another search or use Auto-Detect.</div>`;
      }

      dom.cityPickerList.innerHTML = html;

      dom.cityPickerList.querySelectorAll('.city-picker-item').forEach(item => {
        item.addEventListener('click', () => {
          const key = item.dataset.cityKey;
          if (key) selectCity(key);
        });
      });
    }

    function performAutoDetectLocation(btnEl) {
      if (!window.AthanEngine || !window.AthanEngine.detectLocation) {
        showToast('Location service not initialized.');
        return;
      }

      const originalHtml = btnEl ? btnEl.innerHTML : '';
      if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerHTML = '<span>⏳</span> Detecting...';
      }
      showToast('🎯 Detecting your location...');

      window.AthanEngine.detectLocation(
        (loc) => {
          if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = originalHtml;
          }

          const lat = loc.lat;
          const lng = loc.lng;
          const distKm = window.AthanEngine.distanceKm;

          // Proximity checks for Irbid / Amman Awqaf
          if (distKm && distKm(lat, lng, 32.55253, 35.84741) <= 35) {
            selectCity('Irbid');
            showToast(`📍 Irbid detected (${loc.source}) · Synced with Official Jordan Awqaf`);
            return;
          }
          if (distKm && distKm(lat, lng, 31.9539, 35.9106) <= 28) {
            selectCity('Amman');
            showToast(`📍 Amman detected (${loc.source}) · Synced with Official Jordan Awqaf`);
            return;
          }

          // Check if close to another known city (< 30km)
          let nearestKey = null;
          let minDistance = Infinity;
          if (window.AthanEngine.CITIES && distKm) {
            for (const key of Object.keys(window.AthanEngine.CITIES)) {
              const c = window.AthanEngine.CITIES[key];
              const d = distKm(lat, lng, c.lat, c.lng);
              if (d < minDistance) {
                minDistance = d;
                nearestKey = key;
              }
            }
          }

          if (nearestKey && minDistance <= 30) {
            selectCity(nearestKey);
            const c = window.AthanEngine.CITIES[nearestKey];
            showToast(`📍 ${c.nameEn} detected (${loc.source})`);
          } else {
            selectCity('custom', loc);
            showToast(`📍 Location detected: ${loc.city || 'Current Location'}${loc.country ? ', ' + loc.country : ''}`);
          }
        },
        (err) => {
          if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = originalHtml;
          }
          showToast(`⚠️ Location detect: ${err || 'Unavailable'}. Please select your city.`);
        }
      );
    }

    if (dom.btnAthanChangeCity) {
      dom.btnAthanChangeCity.addEventListener('click', (e) => {
        e.preventDefault();
        openCityPickerModal();
      });
    }

    if (dom.btnAthanAutoDetect) {
      dom.btnAthanAutoDetect.addEventListener('click', (e) => {
        e.preventDefault();
        performAutoDetectLocation(dom.btnAthanAutoDetect);
      });
    }

    if (dom.btnAthanAutoDetectSettings) {
      dom.btnAthanAutoDetectSettings.addEventListener('click', (e) => {
        e.preventDefault();
        performAutoDetectLocation(dom.btnAthanAutoDetectSettings);
      });
    }

    if (dom.btnCityModalAutoDetect) {
      dom.btnCityModalAutoDetect.addEventListener('click', (e) => {
        e.preventDefault();
        performAutoDetectLocation(dom.btnCityModalAutoDetect);
      });
    }

    if (dom.btnCloseCityPicker) {
      dom.btnCloseCityPicker.addEventListener('click', (e) => {
        e.preventDefault();
        closeCityPickerModal();
      });
    }

    if (dom.modalCityPicker) {
      dom.modalCityPicker.addEventListener('click', (e) => {
        if (e.target === dom.modalCityPicker) {
          closeCityPickerModal();
        }
      });
    }

    if (dom.inputCitySearch) {
      dom.inputCitySearch.addEventListener('input', (e) => {
        renderCityPickerList(e.target.value);
      });
    }

    if (dom.chkAthanModeEnabled) {
      dom.chkAthanModeEnabled.addEventListener('change', (e) => {
        state.athanModeEnabled = e.target.checked;
        if (!state.athanModeEnabled) {
          if (state.mode === 'athan') {
            window.switchTab('clock');
          }
          if (window.AthanEngine) {
            window.AthanEngine.stopAthan();
          }
        }
        saveSettings();
        updateAthanUI();
        if (state.athanModeEnabled) {
          updateAthanTicker(new Date());
        }
        showToast(`Athan Mode: ${state.athanModeEnabled ? 'ENABLED' : 'DISABLED'}`);
      });
    }

    if (dom.chkAthanEnabled) {
      dom.chkAthanEnabled.addEventListener('change', (e) => {
        state.athanEnabled = e.target.checked;
        saveSettings();
        showToast(`Athan Alerts: ${state.athanEnabled ? 'ENABLED' : 'DISABLED'}`);
      });
    }

    if (dom.selectAthanCity) {
      dom.selectAthanCity.addEventListener('change', (e) => {
        selectCity(e.target.value);
      });
    }

    if (dom.selectAthanAudioType) {
      dom.selectAthanAudioType.addEventListener('change', (e) => {
        state.athanSoundType = e.target.value;
        saveSettings();
        showToast(`Athan Recitation Voice updated`);
      });
    }

    if (dom.sliderMaghribOffset) {
      dom.sliderMaghribOffset.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        state.athanMaghribOffset = val;
        if (dom.valMaghribOffset) dom.valMaghribOffset.textContent = (val >= 0 ? '+' : '') + val + ' min';
        todayPrayerCacheDate = null;
        updateAthanUI();
        updateAthanTicker(new Date());
      });
      dom.sliderMaghribOffset.addEventListener('change', () => {
        saveSettings();
      });
    }
  }

  // --- Screen Wake Lock ---
  let wakeLock = null;
  async function requestWakeLock() {
    if ('wakeLock' in navigator && state.wakeLockEnabled) {
      try {
        wakeLock = await navigator.wakeLock.request('screen');
      } catch (err) {
        console.warn('Wake Lock error:', err);
      }
    }
  }

  // --- Global Window Helpers for Native Mac Wrapper ---
  window.toggleAnalogDigital = toggleAnalogDigital;

  window.switchTab = function (mode) {
    if (!mode) return;
    if (mode === 'athan' && state.athanModeEnabled === false) return;
    if (mode === 'pomodoro' && state.pomoModeEnabled === false) return;
    try {
      state.mode = mode;
      document.body.classList.toggle('mode-media', mode === 'media');
      document.body.dataset.mode = mode;
      document.querySelectorAll('.tab-btn').forEach(t => {
        const isTarget = t.getAttribute('data-mode') === mode;
        t.classList.toggle('active', isTarget);
      });
      if (dom && dom.views) {
        Object.keys(dom.views).forEach(key => {
          if (dom.views[key]) {
            dom.views[key].classList.toggle('active', key === mode);
          }
        });
      }
    } catch (err) {
      console.error('[switchTab DOM error]:', err);
    }

    try {
      // Immediately refresh target view UI when switching tabs
      if (mode === 'timer') updateTimerUI();
      if (mode === 'stopwatch') {
        const current = state.sw.isRunning
          ? state.sw.elapsedTime + (performance.now() - state.sw.startTime)
          : state.sw.elapsedTime;
        updateStopwatchUI(current);
      }
      if (mode === 'pomodoro') updatePomoUI();
      if (mode === 'alarms') renderAlarmsList();
      if (mode === 'athan') updateAthanUI();
      if (mode === 'tasks') {
        if (typeof renderTasks === 'function') renderTasks();
        if (dom.inputNewTask) {
          setTimeout(() => dom.inputNewTask.focus(), 60);
        }
      }
      if (dom.lblNowPlayingPrefix) {
        dom.lblNowPlayingPrefix.textContent = (mode === 'media') ? 'Now Playing:' : 'Media Active (Background):';
      }
      if (dom.nowPlayingTitle && mediaPlaybackInfo.mediaTitle) {
        dom.nowPlayingTitle.textContent = mediaPlaybackInfo.mediaTitle;
      }
      if (mode === 'media') {
        updateMediaViewFrame();
        requestAnimationFrame(updateMediaViewFrame);
        setTimeout(updateMediaViewFrame, 50);
      } else {
        hideMediaViewFrame();
      }
    } catch (err) {
      console.error(`[switchTab ${mode} render error]:`, err);
    }

    try {
      // Contextual shortcuts hint
      const hintsWrap = document.querySelector('.shortcuts-hint');
      if (hintsWrap) {
        if (mode === 'pomodoro') {
          hintsWrap.innerHTML = `
            <span class="hint-item"><kbd>⌘1..8</kbd> Switch View</span>
            <span class="hint-item" style="color: #64d2ff; font-weight: 600;"><kbd>1/2/3</kbd> or <kbd>←/→</kbd> Change Phase</span>
            <span class="hint-item"><kbd>Space</kbd> Start/Pause</span>
            <span class="hint-item"><kbd>K</kbd> Skip</span>
            <span class="hint-item"><kbd>+/-</kbd> Rounds</span>
          `;
        } else if (mode === 'media') {
          hintsWrap.innerHTML = `
            <span class="hint-item"><kbd>⌘1..8</kbd> Switch View</span>
            <span class="hint-item" style="color: #64d2ff; font-weight: 600;"><kbd>P</kbd> Picture-in-Picture</span>
            <span class="hint-item"><kbd>Space</kbd> Play/Pause</span>
            <span class="hint-item"><kbd>F</kbd> Fullscreen</span>
            <span class="hint-item"><kbd>T</kbd> Float Clock</span>
          `;
        } else if (mode === 'tasks') {
          hintsWrap.innerHTML = `
            <span class="hint-item"><kbd>⌘1..8</kbd> Switch View</span>
            <span class="hint-item"><kbd>Enter</kbd> Add Task</span>
            <span class="hint-item"><kbd>🍅</kbd> Focus with Pomodoro</span>
          `;
        } else {
          hintsWrap.innerHTML = `
            <span class="hint-item"><kbd>⌘1..8</kbd> Switch View</span>
            <span class="hint-item"><kbd>F</kbd> Fullscreen</span>
            <span class="hint-item"><kbd>H</kbd> 12/24H</span>
            <span class="hint-item"><kbd>B</kbd> Next Theme</span>
            <span class="hint-item"><kbd>Space</kbd> Start/Pause</span>
          `;
        }
      }
    } catch (err) {
      console.warn('[switchTab hints error]:', err);
    }
  };

  let activeMediaSection = 'media'; // 'media' (YouTube/Quran player) or 'browser' (Google/Web)
  const mediaPlaybackInfo = {
    mediaTitle: 'YouTube',
    mediaUrl: 'https://www.youtube.com',
    browserTitle: 'Google',
    browserUrl: 'https://www.google.com'
  };

  function updateMediaChips() {
    if (dom.btnMediaGoogle) {
      dom.btnMediaGoogle.classList.toggle('active', activeMediaSection === 'browser');
    }
    if (dom.btnMediaYoutube) {
      dom.btnMediaYoutube.classList.toggle('active', activeMediaSection === 'media' && (mediaPlaybackInfo.mediaUrl.includes('youtube.com') || mediaPlaybackInfo.mediaUrl.includes('youtu.be')));
    }
    if (dom.btnMediaQuran) {
      dom.btnMediaQuran.classList.toggle('active', activeMediaSection === 'media' && mediaPlaybackInfo.mediaUrl.includes('qurancentral.com'));
    }
  }

  function updateMediaViewFrame() {
    if (state.mediaWindowMode === 'separate') return;
    if (!dom.mediaViewportAnchor) return;
    const rect = dom.mediaViewportAnchor.getBoundingClientRect();
    if (rect.width <= 10 || rect.height <= 10) return;
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
      window.webkit.messageHandlers.mediaNav.postMessage({
        action: 'updateFrame',
        visible: true,
        target: activeMediaSection,
        bounds: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height)
        }
      });
    }
  }

  function hideMediaViewFrame() {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
      window.webkit.messageHandlers.mediaNav.postMessage({
        action: 'updateFrame',
        visible: false,
        target: activeMediaSection
      });
    }
  }

  let isMediaCurrentlyPaused = false;
  window.onMediaNavStateChanged = function (title, url, source) {
    if (source === 'browser') {
      mediaPlaybackInfo.browserTitle = title || 'Google';
      mediaPlaybackInfo.browserUrl = url || 'https://www.google.com';
      if (activeMediaSection === 'browser' && dom.inputMediaUrl && document.activeElement !== dom.inputMediaUrl) {
        dom.inputMediaUrl.value = url;
      }
    } else {
      let clean = (title || '').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube\s*$/i, '').trim();
      if (clean && clean !== 'YouTube') {
        mediaPlaybackInfo.mediaTitle = clean;
      } else if (!mediaPlaybackInfo.mediaTitle) {
        mediaPlaybackInfo.mediaTitle = 'YouTube';
      }
      if (url) mediaPlaybackInfo.mediaUrl = url;

      if (dom.nowPlayingTitle) {
        dom.nowPlayingTitle.textContent = mediaPlaybackInfo.mediaTitle;
      }
      if (dom.mediaNowPlayingBar && state.showNowPlayingBar !== false) {
        dom.mediaNowPlayingBar.classList.remove('hide');
      }
      if (activeMediaSection === 'media' && dom.inputMediaUrl && document.activeElement !== dom.inputMediaUrl) {
        dom.inputMediaUrl.value = mediaPlaybackInfo.mediaUrl;
      }
      try {
        localStorage.setItem('chrono_media_session', JSON.stringify({
          title: mediaPlaybackInfo.mediaTitle,
          url: mediaPlaybackInfo.mediaUrl,
          currentTime: mediaPlaybackInfo.currentTime || 0,
          duration: mediaPlaybackInfo.duration || 0,
          paused: isMediaCurrentlyPaused
        }));
      } catch (_) {}
    }
    updateMediaChips();
  };

  window.onMediaNavProgress = function (title, url, currentTime, duration, paused) {
    if (title && title !== 'YouTube') {
      mediaPlaybackInfo.mediaTitle = title;
    }
    if (url) {
      mediaPlaybackInfo.mediaUrl = url;
    }
    if (typeof currentTime === 'number') {
      mediaPlaybackInfo.currentTime = currentTime;
    }
    if (typeof duration === 'number') {
      mediaPlaybackInfo.duration = duration;
    }
    isMediaCurrentlyPaused = !!paused;

    if (dom.nowPlayingTitle && mediaPlaybackInfo.mediaTitle) {
      dom.nowPlayingTitle.textContent = mediaPlaybackInfo.mediaTitle;
    }
    if (dom.btnNowPlayingPlaypause) {
      dom.btnNowPlayingPlaypause.textContent = isMediaCurrentlyPaused ? '▶ Play' : '⏸ Pause';
    }
    if (dom.mediaNowPlayingBar && state.showNowPlayingBar !== false) {
      dom.mediaNowPlayingBar.classList.remove('hide');
    }
    if (activeMediaSection === 'media' && dom.inputMediaUrl && document.activeElement !== dom.inputMediaUrl && url) {
      dom.inputMediaUrl.value = url;
    }
    try {
      localStorage.setItem('chrono_media_session', JSON.stringify({
        title: mediaPlaybackInfo.mediaTitle,
        url: mediaPlaybackInfo.mediaUrl,
        currentTime: mediaPlaybackInfo.currentTime || 0,
        duration: mediaPlaybackInfo.duration || 0,
        paused: isMediaCurrentlyPaused
      }));
    } catch (_) {}
    updateMediaChips();
  };

  window.onMediaWindowModeChanged = function (isDetached) {
    state.mediaWindowMode = isDetached ? 'separate' : 'embedded';
    if (dom.selectMediaWindowMode) {
      dom.selectMediaWindowMode.value = state.mediaWindowMode;
    }
    if (dom.mediaDetachedBanner) {
      dom.mediaDetachedBanner.classList.toggle('hide', !isDetached);
    }
    if (dom.lblMediaDetach) {
      dom.lblMediaDetach.textContent = isDetached ? 'Embed' : 'Pop Out';
    }
    if (dom.btnMediaDetach) {
      dom.btnMediaDetach.title = isDetached ? 'Dock back into Smart Clock' : 'Open in Separate Complete Window';
    }
    if (isDetached) {
      hideMediaViewFrame();
    } else {
      updateMediaViewFrame();
    }
  };

  function setupMediaControls() {
    if (dom.btnMediaBack) {
      dom.btnMediaBack.addEventListener('click', () => {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'back', target: activeMediaSection });
        }
      });
    }
    if (dom.btnMediaForward) {
      dom.btnMediaForward.addEventListener('click', () => {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'forward', target: activeMediaSection });
        }
      });
    }
    if (dom.btnMediaReload) {
      dom.btnMediaReload.addEventListener('click', () => {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'reload', target: activeMediaSection });
        }
      });
    }
    if (dom.btnMediaQuran) {
      dom.btnMediaQuran.addEventListener('click', () => {
        activeMediaSection = 'media';
        updateMediaChips();
        if (dom.inputMediaUrl) {
          dom.inputMediaUrl.value = 'https://qurancentral.com/audio/search';
          dom.inputMediaUrl.placeholder = 'Search Quran or enter web address...';
        }
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'switchTarget', target: 'media' });
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'load', target: 'media', url: 'https://qurancentral.com/audio/search' });
        }
      });
    }
    if (dom.btnMediaYoutube) {
      dom.btnMediaYoutube.addEventListener('click', () => {
        activeMediaSection = 'media';
        const ytUrl = (mediaPlaybackInfo.mediaUrl && (mediaPlaybackInfo.mediaUrl.includes('youtube.com') || mediaPlaybackInfo.mediaUrl.includes('youtu.be')))
          ? mediaPlaybackInfo.mediaUrl
          : 'https://www.youtube.com';
        mediaPlaybackInfo.mediaUrl = ytUrl;
        updateMediaChips();
        if (dom.inputMediaUrl) {
          dom.inputMediaUrl.value = ytUrl;
          dom.inputMediaUrl.placeholder = 'Search YouTube or enter web address...';
        }
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'switchTarget', target: 'media' });
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'load', target: 'media', url: ytUrl });
        }
      });
    }
    if (dom.btnMediaGoogle) {
      dom.btnMediaGoogle.addEventListener('click', () => {
        activeMediaSection = 'browser';
        updateMediaChips();
        if (dom.inputMediaUrl) {
          dom.inputMediaUrl.value = mediaPlaybackInfo.browserUrl || 'https://www.google.com';
          dom.inputMediaUrl.placeholder = 'Search Google or enter web address...';
        }
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'switchTarget', target: 'browser' });
          if (!mediaPlaybackInfo.browserUrl || mediaPlaybackInfo.browserUrl.includes('about:blank')) {
            window.webkit.messageHandlers.mediaNav.postMessage({ action: 'load', target: 'browser', url: 'https://www.google.com' });
          }
        }
        if (dom.mediaNowPlayingBar) {
          dom.mediaNowPlayingBar.classList.remove('hide');
        }
      });
    }
    const handleUrlSubmit = () => {
      let val = dom.inputMediaUrl ? dom.inputMediaUrl.value.trim() : '';
      if (!val) return;
      let targetUrl = val;

      const isUrl = val.startsWith('http://') || val.startsWith('https://') || (val.includes('.') && !val.includes(' '));
      if (!val.startsWith('http://') && !val.startsWith('https://')) {
        if (isUrl) {
          targetUrl = 'https://' + val;
        } else {
          if (activeMediaSection === 'media') {
            targetUrl = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(val);
          } else {
            targetUrl = 'https://www.google.com/search?q=' + encodeURIComponent(val);
          }
        }
      }

      const isYouTubeTarget = targetUrl.includes('youtube.com') || targetUrl.includes('youtu.be');
      const isQuranTarget = targetUrl.includes('qurancentral.com');

      if (!isYouTubeTarget && !isQuranTarget) {
        // General web browsing / Google: route to browser view so background media audio never cuts off!
        activeMediaSection = 'browser';
        updateMediaChips();
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'switchTarget', target: 'browser' });
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'load', target: 'browser', url: targetUrl });
        }
      } else {
        activeMediaSection = 'media';
        updateMediaChips();
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'switchTarget', target: 'media' });
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'load', target: 'media', url: targetUrl });
        }
      }
    };
    if (dom.btnMediaGo) {
      dom.btnMediaGo.addEventListener('click', handleUrlSubmit);
    }
    if (dom.inputMediaUrl) {
      dom.inputMediaUrl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleUrlSubmit();
      });
    }

    // Pop out to Separate Window / Embed back
    const toggleMediaWindowMode = () => {
      const willDetach = state.mediaWindowMode !== 'separate';
      state.mediaWindowMode = willDetach ? 'separate' : 'embedded';
      saveSettings();
      window.onMediaWindowModeChanged(willDetach);
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
        window.webkit.messageHandlers.mediaNav.postMessage({ action: willDetach ? 'detach' : 'embed' });
      }
      showToast(willDetach ? 'Opened in Separate Window' : 'Embedded inside Smart Clock');
    };

    if (dom.btnMediaDetach) {
      dom.btnMediaDetach.addEventListener('click', toggleMediaWindowMode);
    }
    if (dom.btnMediaReembed) {
      dom.btnMediaReembed.addEventListener('click', toggleMediaWindowMode);
    }
    if (dom.btnMediaBringFront) {
      dom.btnMediaBringFront.addEventListener('click', () => {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'detach' });
        }
      });
    }
    if (dom.btnToggleMediaPopout) {
      dom.btnToggleMediaPopout.addEventListener('click', toggleMediaWindowMode);
    }
    if (dom.selectMediaWindowMode) {
      dom.selectMediaWindowMode.value = state.mediaWindowMode || 'embedded';
      dom.selectMediaWindowMode.addEventListener('change', (e) => {
        const willDetach = e.target.value === 'separate';
        state.mediaWindowMode = e.target.value;
        saveSettings();
        window.onMediaWindowModeChanged(willDetach);
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: willDetach ? 'detach' : 'embed' });
        }
      });
    }

    // Window Style (Complete Window with titlebar vs Frameless)
    if (dom.selectWindowStyle) {
      dom.selectWindowStyle.value = state.windowStyle || 'complete';
      dom.selectWindowStyle.addEventListener('change', (e) => {
        state.windowStyle = e.target.value;
        saveSettings();
        const isComplete = state.windowStyle === 'complete';
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'setWindowStyle', complete: isComplete });
        }
        showToast(`Window Style: ${isComplete ? 'Complete Window (macOS Title Bar)' : 'Frameless Floating'}`);
      });
    }

    // Initialize Native Window Style and Media Detach State
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
      window.webkit.messageHandlers.mediaNav.postMessage({ action: 'setWindowStyle', complete: (state.windowStyle || 'complete') === 'complete' });
      if (state.mediaWindowMode === 'separate') {
        window.webkit.messageHandlers.mediaNav.postMessage({ action: 'detach' });
      }
    }

    if (dom.btnNowPlayingPlaypause) {
      dom.btnNowPlayingPlaypause.addEventListener('click', () => {
        isMediaCurrentlyPaused = !isMediaCurrentlyPaused;
        dom.btnNowPlayingPlaypause.textContent = isMediaCurrentlyPaused ? '▶ Play' : '⏸ Pause';
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          if (!isMediaCurrentlyPaused) {
            window.webkit.messageHandlers.mediaNav.postMessage({
              action: 'playOrRestore',
              url: mediaPlaybackInfo.mediaUrl,
              time: mediaPlaybackInfo.currentTime || 0
            });
          } else {
            window.webkit.messageHandlers.mediaNav.postMessage({ action: 'pause' });
          }
        }
      });
    }

    const triggerMediaPiP = () => {
      toggleMediaVideoPiP();
    };
    if (dom.btnMediaPip) {
      dom.btnMediaPip.addEventListener('click', triggerMediaPiP);
    }
    if (dom.btnNowPlayingPip) {
      dom.btnNowPlayingPip.addEventListener('click', triggerMediaPiP);
    }

    if (dom.btnNowPlayingSwitch) {
      dom.btnNowPlayingSwitch.addEventListener('click', () => {
        if (state.mode !== 'media') {
          window.switchTab('media');
        }
        activeMediaSection = 'media';
        updateMediaChips();
        if (dom.inputMediaUrl) {
          dom.inputMediaUrl.value = mediaPlaybackInfo.mediaUrl || 'https://www.youtube.com';
        }
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'switchTarget', target: 'media' });
        }
      });
    }

    if (window.ResizeObserver && dom.mediaViewportAnchor) {
      const ro = new ResizeObserver(() => {
        if (state.mode === 'media') {
          updateMediaViewFrame();
        }
      });
      ro.observe(dom.mediaViewportAnchor);
    }

    window.addEventListener('resize', () => {
      if (state.mode === 'media') {
        updateMediaViewFrame();
      }
    });
  }

  // Capturing delegation on document guarantees tab clicks work under any circumstance
  let lastTabTapGlobalTime = 0;
  function handleDocumentTabClick(e) {
    const tab = e.target && e.target.closest ? e.target.closest('.tab-btn') : null;
    if (!tab) return;
    const now = Date.now();
    if (now - lastTabTapGlobalTime < 100) return;
    lastTabTapGlobalTime = now;
    const mode = tab.getAttribute('data-mode');
    if (mode && typeof window.switchTab === 'function') {
      e.preventDefault();
      e.stopPropagation();
      window.switchTab(mode);
    }
  }
  document.addEventListener('pointerdown', handleDocumentTabClick, true);
  document.addEventListener('click', handleDocumentTabClick, true);

  window.toggleSettings = function (open) {
    const shouldOpen = open !== undefined ? !!open : dom.settingsModal.classList.contains('hide');
    dom.settingsModal.classList.toggle('hide', !shouldOpen);
    dom.ambientModal.classList.add('hide');

    // When opening settings, ensure the floating clock is visible and not hidden behind the drawer
    if (shouldOpen && dom.floatingClockWidget && state.floatingClockEnabled) {
      dom.floatingClockWidget.classList.remove('hide');
      const rect = dom.floatingClockWidget.getBoundingClientRect();
      const drawerLeft = window.innerWidth - 430;
      if (rect.right > drawerLeft) {
        const targetX = Math.max(20, drawerLeft - rect.width - 24);
        dom.floatingClockWidget.style.left = targetX + 'px';
        dom.floatingClockWidget.style.right = 'auto';
      }
    }
  };

  function updateVisualProperties() {
    document.documentElement.style.setProperty('--clock-scale', state.clockScale / 100);
    document.documentElement.style.setProperty('--led-off-opacity', (state.ghostOpacity / 100).toFixed(3));
    dom.bgOverlay.style.background = `rgba(0, 0, 0, ${state.bgDim / 100})`;
    dom.customBgLayer.style.filter = `blur(${state.bgBlur}px)`;

    // Colon classes
    [dom.colon1, dom.colon2].forEach(c => {
      c.className = `seg-colon colon-${state.colonStyle}`;
    });

    // Update labels next to sliders
    dom.valAlarmVol.textContent = `${state.alarmVolume}%`;
    dom.valGlow.textContent = `${state.glowIntensity}%`;
    dom.valSlant.textContent = `${state.slantAngle}°`;
    dom.valScale.textContent = `${state.clockScale}%`;
    dom.valGhost.textContent = `${state.ghostOpacity}%`;
    dom.valSpeed.textContent = `${(state.canvasSpeed / 10).toFixed(1)}x`;
    dom.valDim.textContent = `${state.bgDim}%`;
    dom.valBlur.textContent = `${state.bgBlur}px`;
  }

  // --- Setup Event Listeners ---
  function setupEvents() {
    // Mode tabs (Click & Pointerdown for 100% immediate mousepad/trackpad response)
    document.querySelectorAll('.tab-btn').forEach(tab => {
      const mode = tab.getAttribute('data-mode');
      let lastActionTime = 0;
      const handleSwitch = (e) => {
        const now = Date.now();
        if (now - lastActionTime < 150) return;
        lastActionTime = now;
        e.preventDefault();
        e.stopPropagation();
        window.switchTab(mode);
      };
      tab.addEventListener('click', handleSwitch);
      tab.addEventListener('pointerdown', handleSwitch);
    });

    // Direct tap to switch styles on clock display
    if (dom.clockDisplayWrap) {
      dom.clockDisplayWrap.style.cursor = 'pointer';
      dom.clockDisplayWrap.title = 'Click to switch style (or tap seconds to toggle seconds)';
      dom.clockDisplayWrap.addEventListener('click', (e) => {
        if (e.target.closest('#ampm-badge') || e.target.closest('#ampm-text') || e.target.closest('#modern-ampm')) {
          dom.btnToggle1224.click();
          return;
        }
        if (e.target.closest('#seconds-pair') || e.target.closest('#colon-2') || e.target.closest('#modern-s') || e.target.closest('.second-hand')) {
          toggleSeconds();
          return;
        }
        toggleAnalogDigital();
      });
    }

    // Direct tap on timer display to start/pause
    if (dom.timerDisplay) {
      dom.timerDisplay.style.cursor = 'pointer';
      dom.timerDisplay.title = 'Click to Start / Pause Timer';
      dom.timerDisplay.addEventListener('click', (e) => {
        e.preventDefault();
        dom.btnTimerStart.click();
      });
    }

    // Direct tap on stopwatch display to start/stop
    if (dom.swMain) {
      dom.swMain.style.cursor = 'pointer';
      dom.swMain.title = 'Click to Start / Stop Stopwatch';
      dom.swMain.addEventListener('click', (e) => {
        e.preventDefault();
        dom.btnSwStart.click();
      });
    }

    // Direct tap on Pomodoro display to start/pause
    if (dom.pomoTime) {
      dom.pomoTime.style.cursor = 'pointer';
      dom.pomoTime.title = 'Click to Start / Pause Pomodoro';
      dom.pomoTime.addEventListener('click', (e) => {
        e.preventDefault();
        dom.btnPomoStart.click();
      });
    }

    // Font Selector Pill in top bar
    if (dom.btnToggleFont) {
      dom.btnToggleFont.addEventListener('click', (e) => {
        e.preventDefault();
        cycleNextFont();
      });
    }

    // Toggle Analog / Digital
    if (dom.btnToggleStyle) {
      dom.btnToggleStyle.addEventListener('click', (e) => {
        e.preventDefault();
        toggleAnalogDigital();
      });
    }

    // 12/24 Hour Toggle
    dom.btnToggle1224.addEventListener('click', (e) => {
      e.preventDefault();
      state.is24Hour = !state.is24Hour;
      dom.labelFormat.textContent = state.is24Hour ? '24H' : '12H';
      dom.chk12h.checked = !state.is24Hour;
      updateClockDisplay();
      saveSettings();
      showToast(`Clock format: ${state.is24Hour ? '24-Hour' : '12-Hour'}`);
    });

    // Seconds Toggle in top bar
    if (dom.btnToggleSeconds) {
      dom.btnToggleSeconds.addEventListener('click', (e) => {
        e.preventDefault();
        toggleSeconds();
      });
    }

    // Sound toggle in top bar
    dom.btnSoundToggle.addEventListener('click', (e) => {
      e.preventDefault();
      setMasterMute(!state.soundEnabled);
    });

    // --- Distraction-Free Focus Fullscreen (Hotkey: F) ---
    function toggleFullscreenZen(force) {
      const isZen = document.body.classList.contains('fullscreen-zen');
      const shouldEnable = force !== undefined ? !!force : !isZen;

      if (shouldEnable) {
        document.body.classList.add('fullscreen-zen');
        showToast('Focus Fullscreen (Press F or ⎋ to exit)');
      } else {
        document.body.classList.remove('fullscreen-zen');
        showToast('Exited Fullscreen');
      }

      if (state.mode === 'media') {
        requestAnimationFrame(updateMediaViewFrame);
        setTimeout(updateMediaViewFrame, 60);
        setTimeout(updateMediaViewFrame, 250);
      }
    }
    window.toggleFullscreenZen = toggleFullscreenZen;

    // Fullscreen button & double-click
    dom.btnFullscreen.addEventListener('click', (e) => {
      e.preventDefault();
      toggleFullscreenZen();
    });

    document.addEventListener('dblclick', (e) => {
      if (['BUTTON', 'INPUT', 'LABEL', 'SELECT'].includes(e.target.tagName)) return;
      if (isPipActive) return; // Prevent double-clicking in PiP mode from expanding to fullscreen
      toggleFullscreenZen();
    });

    // PiP
    if (dom.btnPip) {
      dom.btnPip.addEventListener('click', (e) => {
        e.preventDefault();
        if (state.mode === 'media') {
          toggleMediaVideoPiP();
        } else {
          togglePictureInPicture();
        }
      });
    }

    if (dom.btnExitPip) {
      dom.btnExitPip.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        togglePictureInPicture();
      });
    }

    if (dom.pipFloatingDisplay) {
      dom.pipFloatingDisplay.addEventListener('dblclick', (e) => {
        e.preventDefault();
        e.stopPropagation();
        togglePictureInPicture();
      });
    }

    // Escape key exits PiP or Fullscreen cleanly
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (dom.modalCityPicker && !dom.modalCityPicker.classList.contains('hide')) {
          e.preventDefault();
          dom.modalCityPicker.classList.add('hide');
          return;
        }
        if (dom.settingsModal && !dom.settingsModal.classList.contains('hide')) {
          e.preventDefault();
          dom.settingsModal.classList.add('hide');
          return;
        }
        if (dom.ambientModal && !dom.ambientModal.classList.contains('hide')) {
          e.preventDefault();
          dom.ambientModal.classList.add('hide');
          return;
        }
        if (isPipActive) {
          e.preventDefault();
          e.stopPropagation();
          togglePictureInPicture();
        } else if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      }
    });

    // Settings drawer
    dom.btnSettings.addEventListener('click', (e) => {
      e.preventDefault();
      window.toggleSettings();
    });
    dom.btnCloseSettings.addEventListener('click', (e) => {
      e.preventDefault();
      dom.settingsModal.classList.add('hide');
    });

    // Ambient sound drawer
    dom.btnAmbientSound.addEventListener('click', (e) => {
      e.preventDefault();
      dom.ambientModal.classList.toggle('hide');
      dom.settingsModal.classList.add('hide');
    });
    dom.btnCloseAmbient.addEventListener('click', (e) => {
      e.preventDefault();
      dom.ambientModal.classList.add('hide');
    });

    dom.ambientCards.forEach(card => {
      card.addEventListener('click', (e) => {
        e.preventDefault();
        const sound = card.dataset.sound;
        state.ambientSound = sound;
        dom.ambientCards.forEach(c => c.classList.toggle('active', c.dataset.sound === sound));
        startAmbientSound(sound);
      });
    });

    dom.ambientVolumeSlider.addEventListener('input', (e) => {
      state.ambientVolume = parseInt(e.target.value, 10);
      if (ambientNodes && ambientNodes.gain) {
        ambientNodes.gain.gain.setValueAtTime((state.ambientVolume / 100) * 0.35, audioCtx.currentTime);
      }
    });

    // Quick theme chip
    dom.btnQuickTheme.addEventListener('click', (e) => {
      e.preventDefault();
      cycleNextTheme();
    });

    // Light / Dark Mode Toggle
    if (dom.btnToggleLightMode) {
      dom.btnToggleLightMode.addEventListener('click', (e) => {
        e.preventDefault();
        toggleLightDarkMode();
      });
    }

    if (dom.chkLightMode) {
      dom.chkLightMode.addEventListener('change', (e) => {
        if (e.target.checked) {
          applyTheme('light');
          showToast('Switched to Light Mode (Studio Light)');
        } else {
          applyTheme('oled');
          showToast('Switched to Dark Mode (OLED Black)');
        }
      });
    }

    // Settings: Master Sound Toggle
    dom.chkSoundEnabled.addEventListener('change', (e) => {
      setMasterMute(e.target.checked);
    });

    // Settings: Alarm Sound & Test
    dom.selectAlarmSound.addEventListener('change', (e) => {
      state.alarmSound = e.target.value;
      saveSettings();
    });

    dom.btnTestSound.addEventListener('click', (e) => {
      e.preventDefault();
      getAudioContext();
      playAlertSound(state.alarmSound);
    });

    dom.sliderAlarmVolume.addEventListener('input', (e) => {
      state.alarmVolume = parseInt(e.target.value, 10);
      dom.valAlarmVol.textContent = `${state.alarmVolume}%`;
      saveSettings();
    });

    dom.selectTickType.addEventListener('change', (e) => {
      state.tickType = e.target.value;
      if (state.tickType !== 'none') getAudioContext();
      saveSettings();
    });

    // Settings: Clock Style
    dom.clockStyleRadios.forEach(radio => {
      radio.addEventListener('change', (e) => {
        setClockStyle(e.target.value);
      });
    });

    // Settings: Font Family Chips
    dom.fontChips.forEach(chip => {
      chip.addEventListener('click', (e) => {
        e.preventDefault();
        setClockFont(chip.dataset.font);
      });
    });

    // Settings: Color Dots & Custom Picker
    dom.colorDots.forEach(dot => {
      dot.addEventListener('click', (e) => {
        e.preventDefault();
        setLedColor(dot.dataset.color);
      });
    });

    dom.customColorPicker.addEventListener('input', (e) => {
      setLedColor(e.target.value);
    });

    // Sliders: Glow, Slant, Scale, Ghost
    dom.sliderGlowIntensity.addEventListener('input', (e) => {
      state.glowIntensity = parseInt(e.target.value, 10);
      dom.valGlow.textContent = `${state.glowIntensity}%`;
      setLedColor(state.ledColor);
      saveSettings();
    });

    dom.sliderSlantAngle.addEventListener('input', (e) => {
      state.slantAngle = parseInt(e.target.value, 10);
      dom.valSlant.textContent = `${state.slantAngle}°`;
      updateDigitSkew();
      saveSettings();
    });

    dom.sliderClockScale.addEventListener('input', (e) => {
      state.clockScale = parseInt(e.target.value, 10);
      dom.valScale.textContent = `${state.clockScale}%`;
      document.documentElement.style.setProperty('--clock-scale', state.clockScale / 100);
      saveSettings();
    });

    dom.sliderGhostOpacity.addEventListener('input', (e) => {
      state.ghostOpacity = parseInt(e.target.value, 10);
      dom.valGhost.textContent = `${state.ghostOpacity}%`;
      document.documentElement.style.setProperty('--led-off-opacity', (state.ghostOpacity / 100).toFixed(3));
      saveSettings();
    });

    dom.selectColonStyle.addEventListener('change', (e) => {
      state.colonStyle = e.target.value;
      [dom.colon1, dom.colon2].forEach(c => {
        c.className = `seg-colon colon-${state.colonStyle}`;
      });
      saveSettings();
    });

    // Backgrounds & Speed
    dom.bgItems.forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        applyTheme(item.dataset.bg);
      });
    });

    dom.sliderCanvasSpeed.addEventListener('input', (e) => {
      state.canvasSpeed = parseInt(e.target.value, 10);
      dom.valSpeed.textContent = `${(state.canvasSpeed / 10).toFixed(1)}x`;
      saveSettings();
    });

    dom.customBgInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = function (ev) {
          state.customBgData = ev.target.result;
          applyTheme('custom');
          showToast('Custom wallpaper applied!');
        };
        reader.readAsDataURL(file);
      }
    });

    dom.btnClearCustomBg.addEventListener('click', (e) => {
      e.preventDefault();
      state.customBgData = null;
      applyTheme('oled');
      showToast('Custom wallpaper removed');
    });

    dom.bgDimSlider.addEventListener('input', (e) => {
      state.bgDim = parseInt(e.target.value, 10);
      dom.valDim.textContent = `${state.bgDim}%`;
      dom.bgOverlay.style.background = `rgba(0, 0, 0, ${state.bgDim / 100})`;
      saveSettings();
    });

    dom.bgBlurSlider.addEventListener('input', (e) => {
      state.bgBlur = parseInt(e.target.value, 10);
      dom.valBlur.textContent = `${state.bgBlur}px`;
      dom.customBgLayer.style.filter = `blur(${state.bgBlur}px)`;
      saveSettings();
    });

    // Checkboxes
    dom.chk12h.addEventListener('change', (e) => {
      state.is24Hour = !e.target.checked;
      dom.labelFormat.textContent = state.is24Hour ? '24H' : '12H';
      saveSettings();
    });

    dom.chkLeadingZero.addEventListener('change', (e) => {
      state.leadingZero = e.target.checked;
      saveSettings();
    });

    dom.chkSeconds.addEventListener('change', (e) => {
      toggleSeconds(e.target.checked);
    });

    dom.chkMillis.addEventListener('change', (e) => {
      state.showMillis = e.target.checked;
      saveSettings();
    });

    dom.chkDayInfo.addEventListener('change', (e) => {
      state.showDayInfo = e.target.checked;
      saveSettings();
    });

    dom.chkShowTz.addEventListener('change', (e) => {
      state.showTimezone = e.target.checked;
      saveSettings();
    });

    dom.chkWakelock.addEventListener('change', (e) => {
      state.wakeLockEnabled = e.target.checked;
      if (state.wakeLockEnabled) requestWakeLock();
      saveSettings();
    });

    // Top Bar Icon: Quick Controls Popover (Start/Pause, Break, Rounds)
    if (dom.btnMenuBarToggle) {
      dom.btnMenuBarToggle.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (dom.topbarPomoPopover) {
          const isClosed = dom.topbarPomoPopover.classList.contains('hide');
          dom.topbarPomoPopover.classList.toggle('hide');
          if (isClosed) {
            updateTopbarPopoverUI();
          }
        }
      });
    }

    if (dom.btnPopStartPause) {
      dom.btnPopStartPause.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        window.togglePomoStartPause();
        updateTopbarPopoverUI();
      });
    }

    if (dom.btnPopBreak) {
      dom.btnPopBreak.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (state.pomo.type === 'focus') {
          window.startPomoBreak();
        } else {
          window.startPomoFocus();
        }
        updateTopbarPopoverUI();
      });
    }

    if (dom.btnPopRoundMinus) {
      dom.btnPopRoundMinus.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPomodoroRounds(Math.max(1, (state.pomo.maxRounds || 4) - 1));
        updateTopbarPopoverUI();
      });
    }

    if (dom.btnPopRoundPlus) {
      dom.btnPopRoundPlus.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPomodoroRounds((state.pomo.maxRounds || 4) + 1);
        updateTopbarPopoverUI();
      });
    }

    if (dom.popRoundChips) {
      dom.popRoundChips.forEach(chip => {
        chip.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const r = parseInt(chip.dataset.rounds, 10);
          if (r) setPomodoroRounds(r);
          updateTopbarPopoverUI();
        });
      });
    }

    if (dom.chkPopMenubarSync) {
      dom.chkPopMenubarSync.addEventListener('change', (e) => {
        window.setMenuBarOption(e.target.checked);
      });
    }

    // Dismiss popover when clicking anywhere outside
    document.addEventListener('click', (e) => {
      if (dom.topbarPomoPopover && !dom.topbarPomoPopover.classList.contains('hide')) {
        if (!e.target.closest('.topbar-icon-wrap')) {
          dom.topbarPomoPopover.classList.add('hide');
        }
      }
    });

    if (dom.chkMenuBarEnabled) {
      dom.chkMenuBarEnabled.addEventListener('change', (e) => {
        window.setMenuBarOption(e.target.checked);
        showToast(`macOS Top Menu Bar Clock: ${state.menuBarEnabled ? 'ENABLED' : 'DISABLED'}`);
      });
    }

    if (dom.selectMenuBarContent) {
      dom.selectMenuBarContent.addEventListener('change', (e) => {
        state.menuBarContent = e.target.value;
        state.menuBarShowPomo = (e.target.value === 'pomodoro');
        state.menuBarShowAthan = (e.target.value === 'athan' || e.target.value === 'both_athan');
        if (state.menuBarContent === 'pomodoro' || state.menuBarContent === 'both' || state.menuBarContent === 'athan' || state.menuBarContent === 'both_athan') {
          state.menuBarEnabled = true;
          window.setMenuBarOption(true);
          if (dom.chkMenuBarEnabled) dom.chkMenuBarEnabled.checked = true;
        }
        if (dom.chkMenuBarPomo) dom.chkMenuBarPomo.checked = state.menuBarShowPomo;
        if (dom.chkMenuBarAthan) dom.chkMenuBarAthan.checked = state.menuBarShowAthan;
        if (dom.lblPomoPin) dom.lblPomoPin.textContent = state.menuBarShowPomo ? '🍅 Pinned to Bar' : '🍅 Top Bar';
        updatePomoUI();
        updateMenuBarStatus();
        saveSettings();
        showToast(`Menu Bar: ${dom.selectMenuBarContent.options[dom.selectMenuBarContent.selectedIndex].text}`);
      });
    }

    if (dom.chkMenuBarAthan) {
      dom.chkMenuBarAthan.addEventListener('change', (e) => {
        state.menuBarShowAthan = e.target.checked;
        if (e.target.checked) {
          state.menuBarContent = 'athan';
          state.menuBarShowPomo = false;
          state.menuBarEnabled = true;
          window.setMenuBarOption(true);
          if (dom.chkMenuBarEnabled) dom.chkMenuBarEnabled.checked = true;
          if (dom.selectMenuBarContent) dom.selectMenuBarContent.value = 'athan';
          if (dom.chkMenuBarPomo) dom.chkMenuBarPomo.checked = false;
          showToast('🕌 Athan Prayer Time pinned to Top Menu Bar!');
        } else {
          state.menuBarContent = 'clock';
          if (dom.selectMenuBarContent) dom.selectMenuBarContent.value = 'clock';
          showToast('Menu Bar set to Clock');
        }
        updateMenuBarStatus();
        saveSettings();
      });
    }

    if (dom.chkMenuBarPomo) {
      dom.chkMenuBarPomo.addEventListener('change', (e) => {
        state.menuBarShowPomo = e.target.checked;
        if (e.target.checked) {
          state.menuBarContent = 'pomodoro';
          state.menuBarEnabled = true;
          window.setMenuBarOption(true);
          if (dom.chkMenuBarEnabled) dom.chkMenuBarEnabled.checked = true;
          if (dom.selectMenuBarContent) dom.selectMenuBarContent.value = 'pomodoro';
          if (dom.lblPomoPin) dom.lblPomoPin.textContent = '🍅 Pinned to Bar';
          showToast('🍅 Pomodoro pinned to Top Menu Bar!');
        } else {
          state.menuBarContent = 'auto';
          if (dom.selectMenuBarContent) dom.selectMenuBarContent.value = 'auto';
          if (dom.lblPomoPin) dom.lblPomoPin.textContent = '🍅 Top Bar';
          showToast('Top Menu Bar set to Auto');
        }
        updatePomoUI();
        saveSettings();
      });
    }

    if (dom.btnPomoPinTop) {
      dom.btnPomoPinTop.addEventListener('click', (e) => {
        e.preventDefault();
        state.menuBarShowPomo = !state.menuBarShowPomo;
        state.menuBarContent = state.menuBarShowPomo ? 'pomodoro' : 'auto';
        state.menuBarEnabled = true;
        window.setMenuBarOption(true);
        if (dom.chkMenuBarEnabled) dom.chkMenuBarEnabled.checked = true;
        if (dom.chkMenuBarPomo) dom.chkMenuBarPomo.checked = state.menuBarShowPomo;
        if (dom.selectMenuBarContent) dom.selectMenuBarContent.value = state.menuBarContent;
        if (dom.lblPomoPin) dom.lblPomoPin.textContent = state.menuBarShowPomo ? '🍅 Pinned to Bar' : '🍅 Top Bar';
        updatePomoUI();
        saveSettings();
        showToast(state.menuBarShowPomo ? '🍅 Pomodoro pinned to Top Menu Bar!' : 'Top Menu Bar set to Auto');
      });
    }

    if (dom.headerPomoStatus) {
      dom.headerPomoStatus.addEventListener('click', (e) => {
        e.preventDefault();
        window.switchTab('pomodoro');
      });
    }

    if (dom.chkMenuBarSeconds) {
      dom.chkMenuBarSeconds.addEventListener('change', (e) => {
        state.menuBarShowSeconds = e.target.checked;
        saveSettings();
      });
    }

    if (dom.chkMenuBarDate) {
      dom.chkMenuBarDate.addEventListener('change', (e) => {
        state.menuBarShowDate = e.target.checked;
        saveSettings();
      });
    }

    if (dom.chkMenuBarIcon) {
      dom.chkMenuBarIcon.addEventListener('change', (e) => {
        state.menuBarShowIcon = e.target.checked;
        saveSettings();
      });
    }

    if (dom.chkMenuBarTracker) {
      dom.chkMenuBarTracker.addEventListener('change', (e) => {
        state.menuBarTracker = e.target.checked;
        saveSettings();
      });
    }

    dom.selectDateFormat.addEventListener('change', (e) => {
      state.dateFormat = e.target.value;
      saveSettings();
    });

    // Export & Reset
    dom.btnExportSettings.addEventListener('click', (e) => {
      e.preventDefault();
      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(state, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', 'mac_clock_settings.json');
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      showToast('Settings exported to JSON');
    });

    dom.btnResetDefaults.addEventListener('click', (e) => {
      e.preventDefault();
      if (confirm('Reset all clock customizations to factory defaults?')) {
        localStorage.removeItem('mac_studio_clock_settings_v2');
        location.reload();
      }
    });

    // Timer Controls
    dom.btnTimerStart.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.timer.isRunning) pauseTimer();
      else startTimer();
    });

    dom.btnTimerReset.addEventListener('click', (e) => {
      e.preventDefault();
      resetTimer();
    });

    dom.timerPresets.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const sec = parseInt(btn.dataset.sec, 10);
        setTimerDuration(sec);
      });
    });

    // Tap-to-Customize Clock Digit Pickers (macOS Clock style)
    function setupClockDigitInput({ input, max, min = 0, next, prev, onCommit, onStartRunning }) {
      if (!input) return;

      input.addEventListener('focus', () => {
        input.select();
        if (onStartRunning) onStartRunning();
      });

      input.addEventListener('click', (e) => {
        e.stopPropagation();
        input.select();
      });

      input.addEventListener('input', () => {
        let val = input.value.replace(/\D/g, '');
        if (val.length > 2) val = val.slice(-2);
        input.value = val;
        let num = parseInt(val, 10);
        if (!isNaN(num)) {
          if (num > max) {
            num = max;
            input.value = String(num);
          }
          onCommit(false);
        }
        if (val.length === 2 && next) {
          next.focus();
          next.select();
        }
      });

      input.addEventListener('blur', () => {
        let num = parseInt(input.value, 10);
        if (isNaN(num) || num < min) num = min;
        if (num > max) num = max;
        input.value = String(num).padStart(2, '0');
        onCommit(true);
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          let num = (parseInt(input.value, 10) || 0) + 1;
          if (num > max) num = min;
          input.value = String(num).padStart(2, '0');
          onCommit(true);
          input.select();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          let num = (parseInt(input.value, 10) || 0) - 1;
          if (num < min) num = max;
          input.value = String(num).padStart(2, '0');
          onCommit(true);
          input.select();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
        } else if (e.key === 'Backspace' && input.value === '' && prev) {
          prev.focus();
          prev.select();
        }
      });

      input.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        let num = (parseInt(input.value, 10) || 0) + delta;
        if (num > max) num = min;
        if (num < min) num = max;
        input.value = String(num).padStart(2, '0');
        onCommit(true);
        input.select();
      }, { passive: false });
    }

    // Timer Digits Picker (Tap to Customize)
    const commitTimerFromDigits = (isFinal = true) => {
      const h = parseInt(dom.timerDigitH ? dom.timerDigitH.value : 0, 10) || 0;
      const m = parseInt(dom.timerDigitM ? dom.timerDigitM.value : 0, 10) || 0;
      const s = parseInt(dom.timerDigitS ? dom.timerDigitS.value : 0, 10) || 0;
      const total = (h * 3600) + (m * 60) + s;
      if (total > 0) {
        state.timer.totalSeconds = total;
        state.timer.remainingSeconds = total;
        state.timer.targetTime = null;
        state.timer.isRunning = false;
        clearInterval(state.timer.intervalId);
        dom.btnTimerStart.classList.remove('danger');
        dom.btnTimerStart.querySelector('span').textContent = 'Start';
        dom.timerStatus.textContent = 'READY';
        dom.timerProgressBar.style.strokeDashoffset = 0;
        saveSession();
      }
    };

    const onTimerDigitFocus = () => {
      if (state.timer.isRunning) {
        pauseTimer();
      }
    };

    setupClockDigitInput({
      input: dom.timerDigitH,
      max: 99,
      next: dom.timerDigitM,
      onCommit: commitTimerFromDigits,
      onStartRunning: onTimerDigitFocus
    });

    setupClockDigitInput({
      input: dom.timerDigitM,
      max: 59,
      prev: dom.timerDigitH,
      next: dom.timerDigitS,
      onCommit: commitTimerFromDigits,
      onStartRunning: onTimerDigitFocus
    });

    setupClockDigitInput({
      input: dom.timerDigitS,
      max: 59,
      prev: dom.timerDigitM,
      onCommit: commitTimerFromDigits,
      onStartRunning: onTimerDigitFocus
    });

    // Pomodoro Digits Picker (Tap to Customize)
    const commitPomoFromDigits = (isFinal = true) => {
      const m = parseInt(dom.pomoDigitM ? dom.pomoDigitM.value : 0, 10) || 0;
      const s = parseInt(dom.pomoDigitS ? dom.pomoDigitS.value : 0, 10) || 0;
      const total = (m * 60) + s;
      if (total > 0) {
        const type = state.pomo.type || 'focus';
        state.pomo.durations[type] = total;
        state.pomo.remaining = total;
        state.pomo.targetTime = null;
        state.pomo.isRunning = false;
        clearInterval(state.pomo.intervalId);
        dom.btnPomoStart.classList.remove('danger');
        const label = type === 'focus' ? 'Focus' : 'Break';
        dom.btnPomoStart.querySelector('span').textContent = `Start ${label}`;
        if (type === 'focus') {
          state.pomoFocusMins = Math.round(total / 60);
          state.pomoFocusSec = total;
        }
        updatePomoUI();
        updateMenuBarStatus();
        saveSettings();
        saveSession();
      }
    };

    const onPomoDigitFocus = () => {
      if (state.pomo.isRunning) {
        pausePomo();
      }
    };

    setupClockDigitInput({
      input: dom.pomoDigitM,
      max: 99,
      next: dom.pomoDigitS,
      onCommit: commitPomoFromDigits,
      onStartRunning: onPomoDigitFocus
    });

    setupClockDigitInput({
      input: dom.pomoDigitS,
      max: 59,
      prev: dom.pomoDigitM,
      onCommit: commitPomoFromDigits,
      onStartRunning: onPomoDigitFocus
    });

    if (dom.btnTimerSet) {
      dom.btnTimerSet.addEventListener('click', (e) => {
        e.preventDefault();
        const h = parseInt(dom.inputH ? dom.inputH.value : 0, 10) || 0;
        const m = parseInt(dom.inputM ? dom.inputM.value : 0, 10) || 0;
        const s = parseInt(dom.inputS ? dom.inputS.value : 0, 10) || 0;
        const totalSec = h * 3600 + m * 60 + s;
        if (totalSec > 0) {
          setTimerDuration(totalSec);
          showToast(`✓ Custom timer enabled: ${formatTime(totalSec)}`);
        }
      });
    }

    if (dom.selectTimerSound) {
      dom.selectTimerSound.value = state.timerSound || state.alarmSound || 'chime';
      dom.selectTimerSound.addEventListener('change', (e) => {
        state.timerSound = e.target.value;
        saveSettings();
        showToast(`Timer Alarm Sound: ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

    if (dom.btnTestTimerSound) {
      dom.btnTestTimerSound.addEventListener('click', (e) => {
        e.preventDefault();
        getAudioContext();
        playAlertSound(dom.selectTimerSound ? dom.selectTimerSound.value : (state.timerSound || state.alarmSound));
      });
    }

    // Stopwatch Controls
    dom.btnSwStart.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.sw.isRunning) stopStopwatch();
      else startStopwatch();
    });

    dom.btnSwLap.addEventListener('click', (e) => {
      e.preventDefault();
      recordLap();
    });

    dom.btnSwReset.addEventListener('click', (e) => {
      e.preventDefault();
      resetStopwatch();
    });

    // Pomodoro Controls
    dom.pomoModes.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        setPomoType(btn.dataset.pomo);
      });
    });

    if (dom.btnPomoPreset25) {
      dom.btnPomoPreset25.addEventListener('click', (e) => {
        e.preventDefault();
        applyCustomPomodoro(25 * 60, 5 * 60, 15 * 60, state.pomo.maxRounds, false);
        showToast('Classic 25/5 Pomodoro set');
      });
    }

    if (dom.btnPomoPreset50Auto) {
      dom.btnPomoPreset50Auto.addEventListener('click', (e) => {
        e.preventDefault();
        applyCustomPomodoro(50 * 60, 10 * 60, 20 * 60, state.pomo.maxRounds, true);
        showToast('⚡ 50m Focus / 10m Break (Auto) Activated!');
      });
    }

    const openPomoConfigModal = () => {
      if (dom.pomoConfigOverlay) dom.pomoConfigOverlay.classList.remove('hide');
      if (dom.pomoConfigCard) dom.pomoConfigCard.classList.remove('hide');
    };

    const closePomoConfigModal = () => {
      if (dom.pomoConfigOverlay) dom.pomoConfigOverlay.classList.add('hide');
      if (dom.pomoConfigCard) dom.pomoConfigCard.classList.add('hide');
    };

    if (dom.btnPomoCustomPill) {
      dom.btnPomoCustomPill.addEventListener('click', (e) => {
        e.preventDefault();
        openPomoConfigModal();
      });
    }

    if (dom.btnPomoToggleConfig) {
      dom.btnPomoToggleConfig.addEventListener('click', (e) => {
        e.preventDefault();
        openPomoConfigModal();
      });
    }

    if (dom.btnPomoConfigClose) {
      dom.btnPomoConfigClose.addEventListener('click', (e) => {
        e.preventDefault();
        closePomoConfigModal();
      });
    }

    if (dom.btnPomoConfigCancel) {
      dom.btnPomoConfigCancel.addEventListener('click', (e) => {
        e.preventDefault();
        closePomoConfigModal();
      });
    }

    if (dom.pomoConfigOverlay) {
      dom.pomoConfigOverlay.addEventListener('click', (e) => {
        if (e.target === dom.pomoConfigOverlay) {
          closePomoConfigModal();
        }
      });
    }

    if (dom.btnTestPomoModalSound) {
      dom.btnTestPomoModalSound.addEventListener('click', (e) => {
        e.preventDefault();
        getAudioContext();
        const snd = dom.pomoModalSelectSound ? dom.pomoModalSelectSound.value : state.pomoSound;
        playAlertSound(snd);
      });
    }

    // Direct Keyboard Round Inputs (Tap-to-type)
    if (dom.pomoCurRoundInput) {
      dom.pomoCurRoundInput.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (val && val >= 1) {
          state.pomo.round = Math.min(state.pomo.maxRounds, val);
          saveSession();
        }
      });

      dom.pomoCurRoundInput.addEventListener('change', (e) => {
        let val = parseInt(e.target.value, 10);
        if (!val || val < 1) val = 1;
        val = Math.min(state.pomo.maxRounds, val);
        e.target.value = val;
        state.pomo.round = val;
        updatePomoUI();
        saveSession();
        showToast(`Current round set to ${val}`);
      });

      dom.pomoCurRoundInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') e.target.blur();
      });

      dom.pomoCurRoundInput.addEventListener('focus', (e) => {
        e.target.select();
      });
    }

    if (dom.pomoDirectRoundInput) {
      dom.pomoDirectRoundInput.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (val && val >= 1) {
          state.pomo.maxRounds = Math.min(999, val);
          state.pomoMaxRounds = state.pomo.maxRounds;
          if (state.pomo.round > state.pomo.maxRounds) state.pomo.round = state.pomo.maxRounds;
          saveSession();
        }
      });

      dom.pomoDirectRoundInput.addEventListener('change', (e) => {
        let val = parseInt(e.target.value, 10);
        if (!val || val < 1) val = 1;
        val = Math.min(999, val);
        e.target.value = val;
        setPomodoroRounds(val);
      });

      dom.pomoDirectRoundInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.target.blur();
        }
      });

      dom.pomoDirectRoundInput.addEventListener('focus', (e) => {
        e.target.select();
      });
    }

    if (dom.btnPomoRoundMinus) {
      dom.btnPomoRoundMinus.addEventListener('click', (e) => {
        e.preventDefault();
        const cur = state.pomo.maxRounds || 4;
        setPomodoroRounds(Math.max(1, cur - 1));
      });
    }

    if (dom.btnPomoRoundPlus) {
      dom.btnPomoRoundPlus.addEventListener('click', (e) => {
        e.preventDefault();
        const cur = state.pomo.maxRounds || 4;
        setPomodoroRounds(Math.min(999, cur + 1));
      });
    }

    if (dom.pomoAutoStatus) {
      dom.pomoAutoStatus.addEventListener('click', (e) => {
        e.preventDefault();
        state.pomo.autoStart = !state.pomo.autoStart;
        state.pomoAutoStart = state.pomo.autoStart;
        updatePomoUI();
        saveSettings();
        saveSession();
        showToast(`Auto-Advance: ${state.pomo.autoStart ? 'ON' : 'OFF'}`);
      });
    }

    if (dom.btnPomoSaveConfig) {
      dom.btnPomoSaveConfig.addEventListener('click', (e) => {
        e.preventDefault();
        const fH = parseInt(dom.pomoInputFocusH ? dom.pomoInputFocusH.value : 0, 10) || 0;
        const fM = parseInt(dom.pomoInputFocusM ? dom.pomoInputFocusM.value : 0, 10) || 0;
        const sH = parseInt(dom.pomoInputShortH ? dom.pomoInputShortH.value : 0, 10) || 0;
        const sM = parseInt(dom.pomoInputShortM ? dom.pomoInputShortM.value : 0, 10) || 0;
        const lH = parseInt(dom.pomoInputLongH ? dom.pomoInputLongH.value : 0, 10) || 0;
        const lM = parseInt(dom.pomoInputLongM ? dom.pomoInputLongM.value : 0, 10) || 0;
        const r = parseInt(dom.pomoInputRounds ? dom.pomoInputRounds.value : 4, 10) || 4;
        const auto = dom.chkPomoAuto ? dom.chkPomoAuto.checked : false;

        const focusSec = (fH * 3600) + (fM * 60) || 1500;
        const shortSec = (sH * 3600) + (sM * 60) || 300;
        const longSec = (lH * 3600) + (lM * 60) || 900;

        applyCustomPomodoro(focusSec, shortSec, longSec, r, auto);
        closePomoConfigModal();
        showToast(`✓ Custom timer enabled: ${formatDurationLabel(focusSec)}`);
      });
    }

    // Drawer Pomodoro Controls
    if (dom.sliderDrawerPomoFocus) {
      dom.sliderDrawerPomoFocus.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (dom.valDrawerFocus) dom.valDrawerFocus.textContent = val;
        state.pomo.durations.focus = val * 60;
        state.pomoFocusMins = val;
        if (state.pomo.type === 'focus') {
          state.pomo.remaining = state.pomo.durations.focus;
          if (state.pomo.isRunning) {
            state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
          }
        }
        updatePomoUI();
        updateMenuBarStatus();
        saveSettings();
        saveSession();
      });
    }

    if (dom.sliderDrawerPomoShort) {
      dom.sliderDrawerPomoShort.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (dom.valDrawerShort) dom.valDrawerShort.textContent = val;
        state.pomo.durations.short = val * 60;
        state.pomoShortMins = val;
        if (state.pomo.type === 'short') {
          state.pomo.remaining = state.pomo.durations.short;
          if (state.pomo.isRunning) {
            state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
          }
        }
        updatePomoUI();
        updateMenuBarStatus();
        saveSettings();
        saveSession();
      });
    }

    if (dom.sliderDrawerPomoLong) {
      dom.sliderDrawerPomoLong.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (dom.valDrawerLong) dom.valDrawerLong.textContent = val;
        state.pomo.durations.long = val * 60;
        state.pomoLongMins = val;
        if (state.pomo.type === 'long') {
          state.pomo.remaining = state.pomo.durations.long;
          if (state.pomo.isRunning) {
            state.pomo.targetTime = Date.now() + state.pomo.remaining * 1000;
          }
        }
        updatePomoUI();
        updateMenuBarStatus();
        saveSettings();
        saveSession();
      });
    }

    if (dom.sliderDrawerPomoRounds) {
      dom.sliderDrawerPomoRounds.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (dom.valDrawerRounds) dom.valDrawerRounds.textContent = val;
        setPomodoroRounds(val);
      });
    }

    if (dom.inputDrawerPomoRounds) {
      dom.inputDrawerPomoRounds.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10);
        if (val && val >= 1) {
          setPomodoroRounds(val);
        }
      });
      dom.inputDrawerPomoRounds.addEventListener('change', (e) => {
        let val = parseInt(e.target.value, 10);
        if (!val || val < 1) val = 1;
        val = Math.min(999, val);
        e.target.value = val;
        setPomodoroRounds(val);
      });
      dom.inputDrawerPomoRounds.addEventListener('focus', (e) => {
        e.target.select();
      });
    }

    if (dom.chkDrawerPomoAuto) {
      dom.chkDrawerPomoAuto.addEventListener('change', (e) => {
        state.pomo.autoStart = e.target.checked;
        state.pomoAutoStart = e.target.checked;
        updatePomoUI();
        saveSettings();
        saveSession();
        showToast(`Auto-Advance: ${state.pomo.autoStart ? 'ON' : 'OFF'}`);
      });
    }

    if (dom.chkPomoModeEnabled) {
      dom.chkPomoModeEnabled.addEventListener('change', (e) => {
        state.pomoModeEnabled = e.target.checked;
        if (!state.pomoModeEnabled) {
          if (state.mode === 'pomodoro') {
            window.switchTab('clock');
          }
          if (state.pomo.isRunning) {
            pausePomo();
          }
        }
        saveSettings();
        updatePomoUI();
        showToast(`Pomodoro Mode: ${state.pomoModeEnabled ? 'ENABLED' : 'DISABLED'}`);
      });
    }

    if (dom.chkPomoSoundEnabled) {
      dom.chkPomoSoundEnabled.addEventListener('change', (e) => {
        state.pomoSoundEnabled = e.target.checked;
        saveSettings();
        updatePomoUI();
        showToast(`Pomodoro Sounds: ${state.pomoSoundEnabled ? 'ENABLED' : 'MUTED'}`);
      });
    }

    const handlePomoSoundChange = (val, text) => {
      state.pomoSound = val;
      saveSettings();
      updatePomoUI();
      if (val !== 'none') {
        playAlertSound(val);
      }
      showToast(`Pomodoro Chime: ${text}`);
    };

    if (dom.selectPomoSound) {
      dom.selectPomoSound.addEventListener('change', (e) => {
        handlePomoSoundChange(e.target.value, e.target.options[e.target.selectedIndex].text);
      });
    }
    if (dom.selectDrawerPomoSound) {
      dom.selectDrawerPomoSound.addEventListener('change', (e) => {
        handlePomoSoundChange(e.target.value, e.target.options[e.target.selectedIndex].text);
      });
    }
    if (dom.pomoModalSelectSound) {
      dom.pomoModalSelectSound.addEventListener('change', (e) => {
        handlePomoSoundChange(e.target.value, e.target.options[e.target.selectedIndex].text);
      });
    }

    if (dom.btnTestPomoSound) {
      dom.btnTestPomoSound.addEventListener('click', (e) => {
        e.preventDefault();
        playPomodoroRing();
        showToast('Playing Pomodoro Completion Ring');
      });
    }
    if (dom.btnTestDrawerPomoSound) {
      dom.btnTestDrawerPomoSound.addEventListener('click', (e) => {
        e.preventDefault();
        playPomodoroRing();
        showToast('Playing Pomodoro Completion Ring');
      });
    }

    const handlePomoTickChange = (val, text) => {
      state.pomoTick = val;
      saveSettings();
      updatePomoUI();
      if (val !== 'none') {
        try {
          const ctx = getAudioContext();
          const now = ctx.currentTime;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          if (val === 'quartz') {
            osc.type = 'sine'; osc.frequency.setValueAtTime(2200, now);
            gain.gain.setValueAtTime(0.02, now); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
          } else if (val === 'mechanical') {
            osc.type = 'triangle'; osc.frequency.setValueAtTime(1100, now);
            gain.gain.setValueAtTime(0.03, now); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
          } else if (val === 'wood') {
            osc.type = 'sine'; osc.frequency.setValueAtTime(420, now);
            gain.gain.setValueAtTime(0.04, now); gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
          }
          osc.connect(gain); gain.connect(ctx.destination);
          osc.start(now); osc.stop(now + 0.035);
        } catch(err) {}
      }
      showToast(`Focus Ticking: ${text}`);
    };

    if (dom.selectPomoTick) {
      dom.selectPomoTick.addEventListener('change', (e) => {
        handlePomoTickChange(e.target.value, e.target.options[e.target.selectedIndex].text);
      });
    }
    if (dom.pomoModalSelectTick) {
      dom.pomoModalSelectTick.addEventListener('change', (e) => {
        handlePomoTickChange(e.target.value, e.target.options[e.target.selectedIndex].text);
      });
    }

    if (dom.pomoQuickPresets) {
      dom.pomoQuickPresets.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          const min = parseInt(btn.dataset.min, 10);
          if (min) setPomodoroFocusDuration(min);
        });
      });
    }

    if (dom.pomoTime) {
      dom.pomoTime.style.cursor = 'pointer';
      dom.pomoTime.addEventListener('click', (e) => {
        if (!state.pomo.isRunning) {
          dom.btnPomoToggleConfig.click();
        }
      });
    }

    dom.btnPomoStart.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.pomo.isRunning) pausePomo();
      else startPomo();
    });

    dom.btnPomoSkip.addEventListener('click', (e) => {
      e.preventDefault();
      const wasRunning = state.pomo.isRunning;
      if (state.pomo.type === 'focus') {
        setPomoType('short');
        showToast('Switched to Short Break');
      } else {
        setPomoType('focus');
        showToast('Switched to Focus');
      }
      if (wasRunning) {
        startPomo();
      }
    });

    dom.btnPomoReset.addEventListener('click', (e) => {
      e.preventDefault();
      setPomoType(state.pomo.type);
      showToast('Pomodoro reset');
    });

    // Alarms Controls
    if (dom.alarmsDefaultSoundSelect) {
      dom.alarmsDefaultSoundSelect.value = state.alarmSound || 'chime';
      dom.alarmsDefaultSoundSelect.addEventListener('change', (e) => {
        state.alarmSound = e.target.value;
        if (dom.selectAlarmSound) dom.selectAlarmSound.value = e.target.value;
        saveSettings();
        showToast(`Default Alarm Sound: ${e.target.options[e.target.selectedIndex].text}`);
      });
    }

    if (dom.btnTestAlarmsSound) {
      dom.btnTestAlarmsSound.addEventListener('click', (e) => {
        e.preventDefault();
        getAudioContext();
        playAlertSound(dom.alarmsDefaultSoundSelect ? dom.alarmsDefaultSoundSelect.value : state.alarmSound);
      });
    }

    if (dom.btnTestNewAlarmSound) {
      dom.btnTestNewAlarmSound.addEventListener('click', (e) => {
        e.preventDefault();
        getAudioContext();
        playAlertSound(dom.alarmNewSound ? dom.alarmNewSound.value : state.alarmSound);
      });
    }

    dom.btnOpenAddAlarm.addEventListener('click', (e) => {
      e.preventDefault();
      dom.addAlarmCard.classList.toggle('hide');
    });

    dom.btnCancelAlarm.addEventListener('click', (e) => {
      e.preventDefault();
      dom.addAlarmCard.classList.add('hide');
    });

    dom.btnSaveAlarm.addEventListener('click', (e) => {
      e.preventDefault();
      const h = String(parseInt(dom.alarmInputH.value, 10) || 0).padStart(2, '0');
      const m = String(parseInt(dom.alarmInputM.value, 10) || 0).padStart(2, '0');
      const label = dom.alarmInputLabel.value.trim() || 'Alarm';
      const sound = dom.alarmNewSound ? dom.alarmNewSound.value : (state.alarmSound || 'chime');

      const selectedDays = [];
      dom.addAlarmCard.querySelectorAll('input[name="alarm-day"]:checked').forEach(c => {
        selectedDays.push(parseInt(c.value, 10));
      });

      state.alarms.push({
        id: 'alarm_' + Date.now(),
        time: `${h}:${m}`,
        label: label,
        sound: sound,
        days: selectedDays.length > 0 ? selectedDays : [0, 1, 2, 3, 4, 5, 6],
        enabled: true
      });

      saveSettings();
      renderAlarmsList();
      dom.addAlarmCard.classList.add('hide');
      dom.alarmInputLabel.value = '';
      showToast(`Alarm set for ${h}:${m}`);
    });

    dom.btnAlarmDismiss.addEventListener('click', (e) => {
      e.preventDefault();
      dismissRingingAlarm();
    });

    dom.btnAlarmSnooze.addEventListener('click', (e) => {
      e.preventDefault();
      snoozeRingingAlarm();
    });

    // --- KEYBOARD SHORTCUTS (CLEAN, CONFLICT-FREE MAPPING) ---
    window.addEventListener('keydown', (e) => {
      const isInput = ['INPUT', 'TEXTAREA'].includes(e.target.tagName);
      if (isInput) return;

      const key = e.key.toLowerCase();
      const hasMeta = e.metaKey;
      const hasAlt = e.altKey;
      const hasCtrl = e.ctrlKey;
      const hasShift = e.shiftKey;

      // 1. Command + 1..8 or Option + 1..8: Switch Views
      if ((hasMeta || hasAlt) && !hasCtrl && !hasShift) {
        if (['1', '2', '3', '4', '5', '6', '7', '8'].includes(key)) {
          e.preventDefault();
          const modes = ['clock', 'timer', 'stopwatch', 'pomodoro', 'alarms', 'athan', 'media', 'tasks'];
          const idx = parseInt(key, 10) - 1;
          if (modes[idx]) {
            if (modes[idx] === 'athan' && state.athanModeEnabled === false) return;
            if (modes[idx] === 'pomodoro' && state.pomoModeEnabled === false) return;
            window.switchTab(modes[idx]);
            showToast(`Switched to ${modes[idx].toUpperCase()}`);
          }
          return;
        }
        if (hasMeta && key === ',') {
          e.preventDefault();
          window.toggleSettings();
          return;
        }
      }

      // 2. Option / Modifier Shortcuts (Cleanly segregated)
      if (hasAlt && !hasMeta && !hasCtrl) {
        if (key === 'f') {
          // Option + F: Cycle Font (never conflicts with F for Fullscreen)
          e.preventDefault();
          cycleNextFont();
          return;
        }
        if (key === 'b') {
          // Option + B: Cycle Background Theme
          e.preventDefault();
          cycleNextTheme();
          return;
        }
        if (key === 'p') {
          // Option + P: Picture-in-Picture
          e.preventDefault();
          if (state.mode === 'media' || (mediaPlaybackInfo && mediaPlaybackInfo.mediaTitle)) {
            toggleMediaVideoPiP();
          } else {
            togglePictureInPicture();
          }
          return;
        }
      }

      // 3. Command + Option + P: Picture-in-Picture
      if (hasMeta && hasAlt && key === 'p') {
        e.preventDefault();
        if (state.mode === 'media' || (mediaPlaybackInfo && mediaPlaybackInfo.mediaTitle)) {
          toggleMediaVideoPiP();
        } else {
          togglePictureInPicture();
        }
        return;
      }

      // If Command or Ctrl is held without matching above, pass through
      if (hasMeta || hasCtrl) return;

      // 4. Escape: Exit Zen Fullscreen, Exit Native Fullscreen, Exit PiP, or close open modals
      if (key === 'escape') {
        e.preventDefault();
        let handledModal = false;
        if (dom.modalCityPicker && !dom.modalCityPicker.classList.contains('hide')) {
          dom.modalCityPicker.classList.add('hide');
          handledModal = true;
        }
        if (dom.settingsModal && !dom.settingsModal.classList.contains('hide')) {
          dom.settingsModal.classList.add('hide');
          handledModal = true;
        }
        if (dom.ambientModal && !dom.ambientModal.classList.contains('hide')) {
          dom.ambientModal.classList.add('hide');
          handledModal = true;
        }
        if (dom.topbarPomoPopover && !dom.topbarPomoPopover.classList.contains('hide')) {
          dom.topbarPomoPopover.classList.add('hide');
          handledModal = true;
        }

        // Dynamically exit fullscreen states (Zen fullscreen, element fullscreen, native window fullscreen)
        if (document.body.classList.contains('fullscreen-zen')) {
          toggleFullscreenZen(false);
        }
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        }
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mediaNav) {
          window.webkit.messageHandlers.mediaNav.postMessage({ action: 'exitWindowFullScreen' });
        }
        if (isPipActive && !handledModal) {
          togglePictureInPicture();
        }
        return;
      }

      // 5. Contextual Pomodoro Navigation (only in pomodoro mode, without modifiers)
      if (state.mode === 'pomodoro' && !hasAlt && !hasShift) {
        const pomoPhases = ['focus', 'short'];
        const currentIdx = Math.max(0, pomoPhases.indexOf(state.pomo.type));

        if (e.key === 'ArrowRight' || e.key === 'Tab') {
          e.preventDefault();
          const nextIdx = (currentIdx + 1) % pomoPhases.length;
          setPomoType(pomoPhases[nextIdx]);
          showToast(`Switched to ${pomoPhases[nextIdx] === 'focus' ? 'FOCUS' : 'SHORT BREAK'}`);
          return;
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          const prevIdx = (currentIdx - 1 + pomoPhases.length) % pomoPhases.length;
          setPomoType(pomoPhases[prevIdx]);
          showToast(`Switched to ${pomoPhases[prevIdx] === 'focus' ? 'FOCUS' : 'SHORT BREAK'}`);
          return;
        } else if (key === 'k') {
          e.preventDefault();
          if (dom.btnPomoSkip) dom.btnPomoSkip.click();
          return;
        } else if (key === '+' || key === '=') {
          e.preventDefault();
          if (dom.btnPomoRoundPlus) dom.btnPomoRoundPlus.click();
          return;
        } else if (key === '-' || key === '_') {
          e.preventDefault();
          if (dom.btnPomoRoundMinus) dom.btnPomoRoundMinus.click();
          return;
        }
      }

      // 6. Dedicated Single-Key Shortcuts (ZERO COLLISIONS)
      if (!hasAlt && !hasShift) {
        if (key === 'f') {
          // F is STRICTLY FULLSCREEN - hides all buttons, all text, pure focus!
          e.preventDefault();
          toggleFullscreenZen();
          return;
        }
        if (key === 't') {
          // T is STRICTLY FLOATING TIME WIDGET
          e.preventDefault();
          window.toggleFloatingClock();
          showToast(`Floating Time: ${state.floatingClockEnabled ? 'ON' : 'OFF'}`);
          return;
        }
        if (key === 's') {
          // S is STRICTLY SECONDS
          e.preventDefault();
          toggleSeconds();
          return;
        }
        if (key === 'd') {
          // D is STRICTLY DIGITAL / ANALOG STYLE
          e.preventDefault();
          toggleAnalogDigital();
          return;
        }
        if (key === 'h') {
          // H is 12 / 24 Hour format
          e.preventDefault();
          dom.btnToggle1224.click();
          return;
        }
        if (key === 'l') {
          // L is Light / Dark mode
          e.preventDefault();
          toggleLightDarkMode();
          return;
        }
        if (key === 'm') {
          // M is Sound Mute
          e.preventDefault();
          dom.btnSoundToggle.click();
          return;
        }
        if (key === 'b') {
          // B is Next Background Theme
          e.preventDefault();
          cycleNextTheme();
          return;
        }
        if (key === 'p') {
          // P is Picture-in-Picture
          e.preventDefault();
          if (state.mode === 'media' || (mediaPlaybackInfo && mediaPlaybackInfo.mediaTitle)) {
            toggleMediaVideoPiP();
          } else {
            togglePictureInPicture();
          }
          return;
        }
        if (key === ' ') {
          // Space is Start / Pause
          e.preventDefault();
          if (state.mode === 'timer') dom.btnTimerStart.click();
          else if (state.mode === 'stopwatch') dom.btnSwStart.click();
          else if (state.mode === 'pomodoro') dom.btnPomoStart.click();
          return;
        }
        if (key === 'r') {
          // R is Reset
          e.preventDefault();
          if (state.mode === 'pomodoro' && dom.btnPomoReset) dom.btnPomoReset.click();
          else if (state.mode === 'stopwatch' && dom.btnSwReset) dom.btnSwReset.click();
          else if (state.mode === 'timer' && dom.btnTimerReset) dom.btnTimerReset.click();
          return;
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const allowed = [' ', 'f', 'h', 'b', 'p', 's', 'd', 'l', 'm', 'r', 'k', '1', '2', '3', '4', '5', '+', '-', '=', '_', 'arrowleft', 'arrowright', 'tab'];
      if (allowed.includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    });

    // Window resize
    window.addEventListener('resize', () => {
      resizeCanvas();
    });

    if ('Notification' in window && Notification.permission === 'default') {
      window.addEventListener('click', () => {
        Notification.requestPermission().catch(() => {});
      }, { once: true });
    }
  }

  // --- 8. Today's Punch List / Tasks Logic ---
  const tasksState = {
    items: [],
    lastDate: ''
  };

  function getTodayDateKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getFormattedToday() {
    const d = new Date();
    const options = { weekday: 'long', month: 'short', day: 'numeric' };
    return d.toLocaleDateString(undefined, options);
  }

  function saveTasks() {
    try {
      localStorage.setItem('chrono_daily_tasks', JSON.stringify({
        lastDate: tasksState.lastDate,
        items: tasksState.items
      }));
    } catch (e) {
      console.warn('Failed to save tasks to localStorage:', e);
    }
  }

  function loadTasks() {
    const today = getTodayDateKey();
    tasksState.lastDate = today;
    try {
      const raw = localStorage.getItem('chrono_daily_tasks');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.items)) {
          if (parsed.lastDate && parsed.lastDate !== today) {
            // Keep incomplete tasks, clear completed tasks from yesterday for a clean slate
            tasksState.items = parsed.items.filter(item => !item.completed);
          } else {
            tasksState.items = parsed.items;
          }
        }
      }
    } catch (e) {
      console.warn('Failed to parse tasks:', e);
      tasksState.items = [];
    }
  }

  function renderTasks() {
    if (!dom.tasksList) return;
    const todayStr = getFormattedToday();
    const total = tasksState.items.length;
    const completed = tasksState.items.filter(t => t.completed).length;

    if (dom.tasksDateSubtitle) {
      dom.tasksDateSubtitle.textContent = `${todayStr} • ${completed} of ${total} done`;
    }
    if (dom.tasksProgressBadge) {
      dom.tasksProgressBadge.textContent = `${completed} / ${total}`;
    }

    if (total === 0) {
      dom.tasksList.innerHTML = '';
      if (dom.tasksEmptyState) dom.tasksEmptyState.classList.remove('hide');
      return;
    }

    if (dom.tasksEmptyState) dom.tasksEmptyState.classList.add('hide');

    dom.tasksList.innerHTML = tasksState.items.map((task) => {
      const escText = task.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      return `
        <li class="task-item ${task.completed ? 'completed' : ''}" data-id="${task.id}">
          <div class="task-left" data-action="toggle">
            <button class="task-checkbox ${task.completed ? 'checked' : ''}" aria-label="Toggle task">
              ${task.completed ? '✓' : ''}
            </button>
            <span class="task-text">${escText}</span>
          </div>
          <div class="task-actions">
            ${!task.completed ? `<button class="task-action-btn btn-pomo-link" data-action="focus" title="Focus on this task in Pomodoro">🍅</button>` : ''}
            <button class="task-action-btn btn-delete-task" data-action="delete" title="Delete task">✕</button>
          </div>
        </li>
      `;
    }).join('');
  }

  function initTasks() {
    loadTasks();
    renderTasks();

    if (dom.formAddTask) {
      dom.formAddTask.addEventListener('submit', (e) => {
        e.preventDefault();
        const text = (dom.inputNewTask.value || '').trim();
        if (!text) return;
        tasksState.items.unshift({
          id: 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
          text,
          completed: false,
          createdAt: Date.now()
        });
        dom.inputNewTask.value = '';
        saveTasks();
        renderTasks();
      });
    }

    if (dom.inputNewTask) {
      dom.inputNewTask.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (dom.formAddTask) {
            dom.formAddTask.dispatchEvent(new Event('submit', { cancelable: true }));
          }
        }
      });
    }

    if (dom.btnClearCompletedTasks) {
      dom.btnClearCompletedTasks.addEventListener('click', () => {
        tasksState.items = tasksState.items.filter(t => !t.completed);
        saveTasks();
        renderTasks();
        showToast('Cleared completed tasks');
      });
    }

    if (dom.tasksList) {
      dom.tasksList.addEventListener('click', (e) => {
        const itemEl = e.target.closest('.task-item');
        if (!itemEl) return;
        const id = itemEl.getAttribute('data-id');
        const task = tasksState.items.find(t => t.id === id);
        if (!task) return;

        const actionEl = e.target.closest('[data-action]');
        const action = actionEl ? actionEl.getAttribute('data-action') : null;

        if (action === 'toggle') {
          task.completed = !task.completed;
          saveTasks();
          renderTasks();
        } else if (action === 'delete') {
          tasksState.items = tasksState.items.filter(t => t.id !== id);
          saveTasks();
          renderTasks();
        } else if (action === 'focus') {
          window.switchTab('pomodoro');
          showToast(`Focus target: "${task.text}"`);
        }
      });
    }
  }

  // --- Fault-Tolerant Initialization ---
  function safeRun(label, fn) {
    try {
      fn();
    } catch (err) {
      console.error(`[Clock Init Error] ${label}:`, err);
    }
  }

  function init() {
    // 1. Critical core: Attach event listeners immediately so all UI inputs & tabs are interactive
    safeRun('setupEvents', setupEvents);

    // 2. Load preferences and saved configuration
    safeRun('loadSettings', loadSettings);

    // 3. Visual SVG & dial initializers
    safeRun('initSevenSegmentSVGs', initSevenSegmentSVGs);
    safeRun('initAnalogDialTicks', initAnalogDialTicks);

    // 4. Synchronize UI form elements safely
    safeRun('populateControls', () => {
      if (dom.labelFormat) dom.labelFormat.textContent = state.is24Hour ? '24H' : '12H';
      if (dom.labelSeconds) dom.labelSeconds.textContent = state.showSeconds ? 'SEC ON' : 'SEC OFF';
      if (dom.btnToggleSeconds) dom.btnToggleSeconds.classList.toggle('off', !state.showSeconds);
      if (dom.sevenSegmentBoard) dom.sevenSegmentBoard.classList.toggle('no-seconds', !state.showSeconds);
      if (dom.modernDigitalBoard) dom.modernDigitalBoard.classList.toggle('no-seconds', !state.showSeconds);
      if (dom.chk12h) dom.chk12h.checked = !state.is24Hour;
      if (dom.chkLeadingZero) dom.chkLeadingZero.checked = state.leadingZero;
      if (dom.chkSeconds) dom.chkSeconds.checked = state.showSeconds;
      if (dom.chkMillis) dom.chkMillis.checked = state.showMillis;
      if (dom.chkDayInfo) dom.chkDayInfo.checked = state.showDayInfo;
      if (dom.chkShowTz) dom.chkShowTz.checked = state.showTimezone;
      if (dom.chkWakelock) dom.chkWakelock.checked = state.wakeLockEnabled;
      if (dom.chkFloatingClock) dom.chkFloatingClock.checked = state.floatingClockEnabled !== false;
      if (dom.sliderFloatingScale) dom.sliderFloatingScale.value = state.floatingClockScale || 100;
      if (dom.valFloatingScale) dom.valFloatingScale.textContent = `${state.floatingClockScale || 100}%`;
      if (dom.chkShowNowPlaying) dom.chkShowNowPlaying.checked = state.showNowPlayingBar !== false;
      if (dom.sliderNowPlayingScale) dom.sliderNowPlayingScale.value = state.nowPlayingScale || 100;
      if (dom.valNowPlayingScale) dom.valNowPlayingScale.textContent = `${state.nowPlayingScale || 100}%`;
      if (dom.chkLightMode) dom.chkLightMode.checked = (state.bgTheme === 'light' || !!state.lightMode);
      if (dom.selectDateFormat) dom.selectDateFormat.value = state.dateFormat;

      if (dom.chkMenuBarEnabled) dom.chkMenuBarEnabled.checked = state.menuBarEnabled;
      if (dom.selectMenuBarContent) dom.selectMenuBarContent.value = state.menuBarContent || 'athan';
      if (dom.chkMenuBarPomo) dom.chkMenuBarPomo.checked = !!state.menuBarShowPomo;
      if (dom.chkMenuBarAthan) dom.chkMenuBarAthan.checked = !!state.menuBarShowAthan;
      if (dom.lblPomoPin) dom.lblPomoPin.textContent = state.menuBarShowPomo ? '🍅 Pinned to Bar' : '🍅 Top Bar';
      if (dom.chkMenuBarSeconds) dom.chkMenuBarSeconds.checked = state.menuBarShowSeconds;
      if (dom.chkMenuBarDate) dom.chkMenuBarDate.checked = state.menuBarShowDate;
      if (dom.chkMenuBarIcon) dom.chkMenuBarIcon.checked = state.menuBarShowIcon;
      if (dom.chkMenuBarTracker) dom.chkMenuBarTracker.checked = state.menuBarTracker;
      if (dom.btnMenuBarToggle) dom.btnMenuBarToggle.classList.toggle('active', state.menuBarEnabled);

      if (dom.chkSoundEnabled) dom.chkSoundEnabled.checked = state.soundEnabled;
      if (dom.iconSoundOn) dom.iconSoundOn.classList.toggle('hide', !state.soundEnabled);
      if (dom.iconSoundOff) dom.iconSoundOff.classList.toggle('hide', state.soundEnabled);
      if (dom.selectAlarmSound) dom.selectAlarmSound.value = state.alarmSound;
      if (dom.alarmsDefaultSoundSelect) dom.alarmsDefaultSoundSelect.value = state.alarmSound;
      if (dom.alarmNewSound) dom.alarmNewSound.value = state.alarmSound;
      if (dom.selectTimerSound) dom.selectTimerSound.value = state.timerSound || state.alarmSound || 'chime';
      if (dom.sliderAlarmVolume) dom.sliderAlarmVolume.value = state.alarmVolume;
      if (dom.selectTickType) dom.selectTickType.value = state.tickType;
      if (dom.selectPomoSound) dom.selectPomoSound.value = state.pomoSound || 'bell';
      if (dom.selectDrawerPomoSound) dom.selectDrawerPomoSound.value = state.pomoSound || 'bell';
      if (dom.selectPomoTick) dom.selectPomoTick.value = state.pomoTick || 'none';
      if (dom.chkPomoModeEnabled) dom.chkPomoModeEnabled.checked = state.pomoModeEnabled !== false;
      if (dom.chkPomoSoundEnabled) dom.chkPomoSoundEnabled.checked = state.pomoSoundEnabled !== false;

      if (dom.sliderGlowIntensity) dom.sliderGlowIntensity.value = state.glowIntensity;
      if (dom.sliderSlantAngle) dom.sliderSlantAngle.value = state.slantAngle;
      if (dom.sliderClockScale) dom.sliderClockScale.value = state.clockScale;
      if (dom.sliderGhostOpacity) dom.sliderGhostOpacity.value = state.ghostOpacity;
      if (dom.selectColonStyle) dom.selectColonStyle.value = state.colonStyle;
      if (dom.sliderCanvasSpeed) dom.sliderCanvasSpeed.value = state.canvasSpeed;
      if (dom.bgDimSlider) dom.bgDimSlider.value = state.bgDim;
      if (dom.bgBlurSlider) dom.bgBlurSlider.value = state.bgBlur;
    });

    // 5. Visual presentation styles
    safeRun('updateDigitSkew', updateDigitSkew);
    safeRun('updateVisualProperties', updateVisualProperties);
    safeRun('setClockFont', () => setClockFont(state.clockFont || 'sf-pro', true));
    safeRun('setClockStyle', () => setClockStyle(state.clockStyle));
    safeRun('setLedColor', () => setLedColor(state.ledColor));
    safeRun('applyTheme', () => applyTheme(state.bgTheme));

    // 6. Subsystem initial views
    safeRun('updateTimerUI', updateTimerUI);
    safeRun('updateStopwatchUI', () => updateStopwatchUI(0));
    safeRun('updatePomoUI', updatePomoUI);
    safeRun('initAthan', initAthan);
    safeRun('updateAthanUI', updateAthanUI);
    safeRun('initTasks', initTasks);
    safeRun('setupMediaControls', setupMediaControls);
    safeRun('requestWakeLock', requestWakeLock);

    // 7. Session restoration
    safeRun('restoreSession', restoreSession);

    // 8. Lifecycle listeners & Floating clock drag
    safeRun('setupFloatingClockDrag', setupFloatingClockDrag);
    safeRun('setupFloatingPomoDrag', setupFloatingPomoDrag);
    safeRun('setupNowPlayingDrag', setupNowPlayingDrag);
    safeRun('lifecycleListeners', () => {
      window.addEventListener('beforeunload', saveSession);
      window.addEventListener('focus', () => {
        refreshBackgroundState();
        updateClockDisplay();
      });
      window.addEventListener('pageshow', () => {
        refreshBackgroundState();
        updateClockDisplay();
      });
    });

    // 9. Main ticker
    safeRun('updateClockDisplay', updateClockDisplay);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
