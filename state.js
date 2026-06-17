// Flow State AI Study Planner State Manager

const STORAGE_KEY = 'flow_state_data';

export const DEFAULT_STATE = {
  subjects: [
    { id: 'ai-prog', name: 'AI Programming', difficulty: 4, grade: 85 },
    { id: 'elective', name: 'Elective Review', difficulty: 2, grade: 88 },
    { id: 'ethics', name: 'Ethics Essay', difficulty: 3, grade: 82 }
  ],
  tasks: [
    { id: 't1', title: 'AI Prototype', subjectId: 'ai-prog', daysRemaining: 3, totalHoursNeeded: 4, completed: false },
    { id: 't2', title: 'Elective Exam', subjectId: 'elective', daysRemaining: 7, totalHoursNeeded: 3, completed: false },
    { id: 't3', title: 'Ethics Essay Assignment', subjectId: 'ethics', daysRemaining: 5, totalHoursNeeded: 3, completed: false }
  ],
  dailyHours: 3,
  weights: {
    'ai-prog': 1.0,
    'elective': 1.0,
    'ethics': 1.0
  },
  studyLog: [
    { day: '2 days ago', status: 'completed', subject: 'AI Programming', hours: 2 },
    { day: '2 days ago', status: 'completed', subject: 'Elective Review', hours: 1 },
    { day: 'Yesterday', status: 'completed', subject: 'AI Programming', hours: 1 },
    { day: 'Yesterday', status: 'completed', subject: 'Ethics Essay', hours: 2 }
  ],
  geminiApiKey: '',
  xp: 0,
  level: 1,
  streak: 0,
  lastActiveDate: ''
};

export function loadState() {
  const data = localStorage.getItem(STORAGE_KEY);
  if (!data) {
    saveState(DEFAULT_STATE);
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
  try {
    const parsed = JSON.parse(data);
    return {
      subjects: parsed.subjects || DEFAULT_STATE.subjects,
      tasks: parsed.tasks || DEFAULT_STATE.tasks,
      dailyHours: parsed.dailyHours !== undefined ? parsed.dailyHours : DEFAULT_STATE.dailyHours,
      weights: parsed.weights || DEFAULT_STATE.weights,
      studyLog: parsed.studyLog || DEFAULT_STATE.studyLog,
      geminiApiKey: parsed.geminiApiKey || DEFAULT_STATE.geminiApiKey,
      xp: parsed.xp !== undefined ? parsed.xp : DEFAULT_STATE.xp,
      level: parsed.level !== undefined ? parsed.level : DEFAULT_STATE.level,
      streak: parsed.streak !== undefined ? parsed.streak : DEFAULT_STATE.streak,
      lastActiveDate: parsed.lastActiveDate !== undefined ? parsed.lastActiveDate : DEFAULT_STATE.lastActiveDate
    };
  } catch (e) {
    console.error('Failed to parse state from localStorage, resetting...', e);
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function resetState() {
  const freshState = JSON.parse(JSON.stringify(DEFAULT_STATE));
  saveState(freshState);
  return freshState;
}

// --- STATE MUTATORS ---

export function addSubject(state, name, difficulty, grade) {
  const id = `sub_${Date.now()}`;
  state.subjects.push({ id, name, difficulty, grade });
  state.weights[id] = 1.0; // Initialize default scheduling weight
  saveState(state);
  return id;
}

export function deleteSubject(state, id) {
  state.subjects = state.subjects.filter(s => s.id !== id);
  delete state.weights[id];
  // Cascade delete all tasks associated with this subject
  state.tasks = state.tasks.filter(t => t.subjectId !== id);
  saveState(state);
}

export function addTask(state, title, subjectId, daysRemaining, totalHoursNeeded) {
  const id = `task_${Date.now()}`;
  state.tasks.push({
    id,
    title,
    subjectId,
    daysRemaining,
    totalHoursNeeded,
    completed: false
  });
  saveState(state);
  return id;
}

export function deleteTask(state, id) {
  state.tasks = state.tasks.filter(t => t.id !== id);
  saveState(state);
}

export function completeStudyBlock(state, subjectId, hours) {
  // Log the completed block
  const subject = state.subjects.find(s => s.id === subjectId);
  const subjectName = subject ? subject.name : 'Custom Study';
  
  state.studyLog.unshift({
    day: 'Today',
    status: 'completed',
    subject: subjectName,
    hours
  });

  // Award XP
  const xpEarned = hours * 10;
  state.xp += xpEarned;

  // Check level-up
  const xpNeeded = state.level * 100;
  let leveledUp = false;
  if (state.xp >= xpNeeded) {
    state.xp -= xpNeeded;
    state.level += 1;
    leveledUp = true;
  }

  // Update streak based on YYYY-MM-DD string comparisons (UTC+8)
  const todayStr = getTodayString();
  if (state.lastActiveDate) {
    const diffDays = getDaysDiff(state.lastActiveDate, todayStr);
    if (diffDays === 1) {
      state.streak += 1;
    } else if (diffDays > 1) {
      state.streak = 1;
    }
    // If diff = 0, they already completed something today; streak stays the same
  } else {
    state.streak = 1;
  }
  state.lastActiveDate = todayStr;

  // Deduct hours from oldest active task matching subject
  const task = state.tasks.find(t => t.subjectId === subjectId && !t.completed);
  if (task) {
    task.totalHoursNeeded = Math.max(0, task.totalHoursNeeded - hours);
    if (task.totalHoursNeeded === 0) {
      task.completed = true;
    }
  }

  saveState(state);
  return { leveledUp, xpEarned };
}

export function missStudyBlock(state, subjectId, hours) {
  const subject = state.subjects.find(s => s.id === subjectId);
  const subjectName = subject ? subject.name : 'Custom Study';

  state.studyLog.unshift({
    day: 'Today',
    status: 'missed',
    subject: subjectName,
    hours
  });
  saveState(state);
}

// Helper: gets current UTC+8 date string (YYYY-MM-DD)
function getTodayString() {
  const d = new Date();
  const utc = d.getTime() + (d.getTimezoneOffset() * 60000);
  const nd = new Date(utc + (3600000 * 8));
  return nd.toISOString().split('T')[0];
}

// Helper: calculates integer calendar days difference
function getDaysDiff(dateStr1, dateStr2) {
  const d1 = new Date(dateStr1);
  const d2 = new Date(dateStr2);
  // Reset time portions for accurate day differences
  d1.setHours(0,0,0,0);
  d2.setHours(0,0,0,0);
  const timeDiff = d2.getTime() - d1.getTime();
  return Math.floor(timeDiff / (1000 * 3600 * 24));
}
