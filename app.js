// Flow State Application Controller
import { 
  loadState, 
  saveState, 
  resetState, 
  addSubject, 
  deleteSubject, 
  addTask, 
  deleteTask, 
  completeStudyBlock, 
  missStudyBlock 
} from './state.js';
import { generateSchedule } from './scheduler.js';
import { triggerAgent } from './agent.js';

let state = null;

// Temporary variables to track the active study slot being check-in
let activeSubjectId = null;
let activeSubjectName = '';
let activeHours = 0;
let activeDetails = '';

// Pomodoro Timer state
let timerInterval = null;
let timerSeconds = 0;
let timerRunning = false;
let activeTimerSubjectId = null;
let activeTimerHours = 0;

// Initialize components and mount DOM events
document.addEventListener('DOMContentLoaded', () => {
  state = loadState();
  
  // Setup inputs
  const slider = document.getElementById('daily-hours-slider');
  slider.value = state.dailyHours;
  document.getElementById('daily-hours-val').textContent = `${state.dailyHours} hrs`;

  const apiKeyInput = document.getElementById('api-key-input');
  apiKeyInput.value = state.geminiApiKey || '';

  // Setup view switcher buttons
  const btnList = document.getElementById('btn-view-list');
  const btnCalendar = document.getElementById('btn-view-calendar');
  
  // Load preferred view from localStorage
  let currentView = localStorage.getItem('flow_state_view') || 'list';
  setViewActive(currentView);

  btnList.addEventListener('click', () => {
    currentView = 'list';
    localStorage.setItem('flow_state_view', 'list');
    setViewActive('list');
    updateAndRender();
  });

  btnCalendar.addEventListener('click', () => {
    currentView = 'calendar';
    localStorage.setItem('flow_state_view', 'calendar');
    setViewActive('calendar');
    updateAndRender();
  });

  function setViewActive(view) {
    if (view === 'list') {
      btnList.classList.add('btn-primary');
      btnList.style.background = 'var(--primary-gradient)';
      btnCalendar.classList.remove('btn-primary');
      btnCalendar.style.background = 'transparent';
    } else {
      btnCalendar.classList.add('btn-primary');
      btnCalendar.style.background = 'var(--primary-gradient)';
      btnList.classList.remove('btn-primary');
      btnList.style.background = 'transparent';
    }
  }

  // Setup Event Listeners
  slider.addEventListener('input', (e) => {
    state.dailyHours = parseInt(e.target.value);
    document.getElementById('daily-hours-val').textContent = `${state.dailyHours} hrs`;
    saveState(state);
    updateAndRender();
  });

  apiKeyInput.addEventListener('change', (e) => {
    state.geminiApiKey = e.target.value.trim();
    saveState(state);
    appendConsoleEntry('action', 'Gemini API Key updated and stored securely.');
  });

  // Data Portability: Export
  const btnExport = document.getElementById('btn-data-export');
  if (btnExport) {
    btnExport.addEventListener('click', () => {
      try {
        const jsonText = JSON.stringify(state, null, 2);
        const blob = new Blob([jsonText], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const dateStr = new Date().toISOString().split('T')[0];
        a.download = `flow_state_backup_${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        appendConsoleEntry('action', 'Exported current study profile backup.');
      } catch (err) {
        appendConsoleEntry('observe', `Error: Failed to export backup. ${err.message}`);
      }
    });
  }

  // Data Portability: Import
  const btnImport = document.getElementById('btn-data-import');
  const inputImport = document.getElementById('input-data-import');
  if (btnImport && inputImport) {
    btnImport.addEventListener('click', () => {
      inputImport.click();
    });

    inputImport.addEventListener('change', (e) => {
      if (e.target.files.length === 0) return;
      const file = e.target.files[0];
      const reader = new FileReader();
      
      reader.onload = async (event) => {
        try {
          const imported = JSON.parse(event.target.result);
          
          // Validate required properties
          const requiredProps = ['subjects', 'tasks', 'dailyHours', 'weights', 'xp', 'level', 'streak'];
          const missing = requiredProps.filter(prop => imported[prop] === undefined);
          if (missing.length > 0) {
            throw new Error(`Invalid backup schema. Missing properties: ${missing.join(', ')}`);
          }
          
          // Custom confirmation warning
          const confirmMsg = "Importing this file will overwrite your active progress (subjects, tasks, level, streak, XP). Proceed?";
          const confirmed = await showCustomConfirm("Import Backup Data", confirmMsg, "Yes, Overwrite");
          if (confirmed) {
            localStorage.setItem('flow_state_data', JSON.stringify(imported));
            state = imported;
            
            // Sync UI settings input values
            slider.value = state.dailyHours;
            document.getElementById('daily-hours-val').textContent = `${state.dailyHours} hrs`;
            apiKeyInput.value = state.geminiApiKey || '';
            
            updateAndRender();
            appendConsoleEntry('observe', `Loaded backup file: "${file.name}"`);
            appendConsoleEntry('action', "Successfully restored study profile from backup.");
          } else {
            appendConsoleEntry('observe', "Data import cancelled by user.");
          }
        } catch (err) {
          alert("Failed to import backup: " + err.message);
          appendConsoleEntry('observe', `Error: Failed to parse backup file "${file.name}". ${err.message}`);
        }
        inputImport.value = ''; // Reset file input
      };
      
      reader.readAsText(file);
    });
  }

  document.getElementById('btn-reset').addEventListener('click', () => {
    state = resetState();
    slider.value = state.dailyHours;
    document.getElementById('daily-hours-val').textContent = `${state.dailyHours} hrs`;
    apiKeyInput.value = '';
    
    // Clear terminal and append greeting
    const consoleBox = document.getElementById('monologue-console');
    consoleBox.innerHTML = '';
    appendConsoleEntry('observe', 'System reset to original Flow State workload.');
    appendConsoleEntry('think', 'Restored tasks: AI Prototype (due 3d), Ethics Essay (due 5d), Elective Exam (due 7d).');
    
    updateAndRender();
  });

  // Modal Setup - Subject
  const modalSubject = document.getElementById('modal-subject');
  const btnOpenSubject = document.getElementById('btn-add-subject-open');
  const btnCloseSubject = document.getElementById('btn-close-subject');
  const btnCancelSubject = document.getElementById('btn-cancel-subject');
  const formSubject = document.getElementById('form-subject');
  const subDiffInput = document.getElementById('sub-difficulty');
  const subDiffVal = document.getElementById('sub-diff-val');

  subDiffInput.addEventListener('input', (e) => {
    subDiffVal.textContent = e.target.value;
  });

  btnOpenSubject.addEventListener('click', () => {
    formSubject.reset();
    subDiffVal.textContent = '3';
    modalSubject.style.display = 'flex';
    document.getElementById('sub-name').focus();
  });

  const closeSubjectModal = () => { modalSubject.style.display = 'none'; };
  btnCloseSubject.addEventListener('click', closeSubjectModal);
  btnCancelSubject.addEventListener('click', closeSubjectModal);
  modalSubject.addEventListener('click', (e) => { if (e.target === modalSubject) closeSubjectModal(); });

  formSubject.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('sub-name').value.trim();
    const difficulty = parseInt(subDiffInput.value);
    const grade = parseFloat(document.getElementById('sub-grade').value);

    addSubject(state, name, difficulty, grade);
    closeSubjectModal();
    updateAndRender();

    appendConsoleEntry('observe', `Student added a new subject: "${name}".`);
    appendConsoleEntry('action', `Initialized scheduling weights for "${name}". Re-routing study planner.`);
  });

  // Modal Setup - Task
  const modalTask = document.getElementById('modal-task');
  const btnOpenTask = document.getElementById('btn-add-task-open');
  const btnCloseTask = document.getElementById('btn-close-task');
  const btnCancelTask = document.getElementById('btn-cancel-task');
  const formTask = document.getElementById('form-task');
  const taskSubSelect = document.getElementById('task-subject-select');
  const noSubWarning = document.getElementById('no-subjects-warning');

  btnOpenTask.addEventListener('click', () => {
    formTask.reset();
    if (state.subjects.length === 0) {
      formTask.style.display = 'none';
      noSubWarning.style.display = 'block';
    } else {
      formTask.style.display = 'flex';
      noSubWarning.style.display = 'none';
      
      // Populate subjects select list
      taskSubSelect.innerHTML = '';
      state.subjects.forEach(sub => {
        const opt = document.createElement('option');
        opt.value = sub.id;
        opt.textContent = sub.name;
        taskSubSelect.appendChild(opt);
      });
    }
    modalTask.style.display = 'flex';
    if (state.subjects.length > 0) {
      document.getElementById('task-title-input').focus();
    }
  });

  const closeTaskModal = () => { modalTask.style.display = 'none'; };
  btnCloseTask.addEventListener('click', closeTaskModal);
  btnCancelTask.addEventListener('click', closeTaskModal);
  modalTask.addEventListener('click', (e) => { if (e.target === modalTask) closeTaskModal(); });

  formTask.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = document.getElementById('task-title-input').value.trim();
    const subjectId = taskSubSelect.value;
    const days = parseInt(document.getElementById('task-days').value);
    const hours = parseInt(document.getElementById('task-hours').value);

    addTask(state, title, subjectId, days, hours);
    closeTaskModal();
    updateAndRender();

    appendConsoleEntry('observe', `Student created a new task: "${title}".`);
    appendConsoleEntry('action', `Recalculated priority weights. Tasks due in ${days} days assigned study slots.`);
  });

  // Modal Setup - Study Block Action (Check-in)
  const modalStudyAction = document.getElementById('modal-study-action');
  const btnCloseStudyAction = document.getElementById('btn-close-study-action');
  const btnCancelStudyAction = document.getElementById('btn-cancel-study-action');
  const btnLogComplete = document.getElementById('btn-log-complete');
  const btnLogMissed = document.getElementById('btn-log-missed');
  const btnStartTimer = document.getElementById('btn-start-timer');

  const closeStudyActionModal = () => { modalStudyAction.style.display = 'none'; };
  btnCloseStudyAction.addEventListener('click', closeStudyActionModal);
  btnCancelStudyAction.addEventListener('click', closeStudyActionModal);
  modalStudyAction.addEventListener('click', (e) => { if (e.target === modalStudyAction) closeStudyActionModal(); });

  btnLogComplete.addEventListener('click', () => {
    closeStudyActionModal();
    const { leveledUp, xpEarned } = completeStudyBlock(state, activeSubjectId, activeHours);
    updateAndRender();

    appendConsoleEntry('observe', `Manually logged study block: "${activeSubjectName}" (${activeHours}h).`);
    appendConsoleEntry('action', `Awarded +${xpEarned} XP. Streak updated to ${state.streak} days.`);
    
    if (leveledUp) {
      appendConsoleEntry('action', `🎉 LEVEL UP! Student reached Level ${state.level}. Dynamic focus parameters upgraded.`);
      triggerLevelUpCelebration(state.level);
    }
  });

  btnLogMissed.addEventListener('click', () => {
    closeStudyActionModal();
    missStudyBlock(state, activeSubjectId, activeHours);
    updateAndRender();

    appendConsoleEntry('observe', `Marked study block as missed: "${activeSubjectName}" (${activeHours}h).`);
    appendConsoleEntry('think', `Workload backlog increased. Retaining high study weights.`);
  });

  btnStartTimer.addEventListener('click', () => {
    closeStudyActionModal();
    openTimerModal(activeSubjectId, activeSubjectName, activeHours, activeDetails);
  });

  // Modal Setup - Pomodoro Timer
  const modalTimer = document.getElementById('modal-timer');
  const btnTimerToggle = document.getElementById('btn-timer-toggle');
  const btnTimerCancel = document.getElementById('btn-timer-cancel');

  btnTimerToggle.addEventListener('click', () => {
    toggleTimer();
  });

  btnTimerCancel.addEventListener('click', () => {
    cancelTimer();
  });

  // Modal Setup - Level Up Celebration
  const modalLevelUp = document.getElementById('modal-level-up');
  document.getElementById('btn-celeb-close').addEventListener('click', () => {
    modalLevelUp.style.display = 'none';
  });

  // Scenario Buttons
  document.getElementById('btn-sim-grade').addEventListener('click', () => runScenario('low_grade'));
  document.getElementById('btn-sim-missed').addEventListener('click', () => runScenario('missed_sessions'));
  document.getElementById('btn-sim-exam').addEventListener('click', () => runScenario('major_exam'));

  // Custom Prompt
  const queryInput = document.getElementById('custom-query-input');
  const submitBtn = document.getElementById('send-query-btn');

  const handleCustomSubmit = () => {
    const text = queryInput.value.trim();
    if (!text) return;
    queryInput.value = '';
    runScenario('custom', text);
  };

  submitBtn.addEventListener('click', handleCustomSubmit);
  queryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleCustomSubmit();
  });

  // Start clock
  startClock();

  // Render application
  updateAndRender();

  // Trigger startup proactive daily briefing
  runScenario('daily_briefing');
});

function updateAndRender() {
  const result = generateSchedule(state);
  
  const viewPreference = localStorage.getItem('flow_state_view') || 'list';
  if (viewPreference === 'list') {
    renderSchedule(result.schedule);
  } else {
    renderScheduleCalendar(result.schedule);
  }
  
  renderTasks(state.tasks, result.atRiskTasks);
  renderSubjects(state.subjects);
  renderWeights(state.weights, state.subjects);
  renderBattery(result.schedule, state.dailyHours);
  renderUserStats();
}

function renderSchedule(schedule) {
  const container = document.getElementById('schedule-container');
  container.innerHTML = '';

  if (schedule.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; color: var(--text-dark); padding: 2rem 0; font-size: 0.9rem;">
        No study tasks scheduled. Add tasks or increase your study hours.
      </div>
    `;
    return;
  }

  schedule.forEach(dayBlock => {
    const dayEl = document.createElement('div');
    dayEl.className = 'schedule-day';
    
    dayEl.innerHTML = `
      <div class="day-header">${dayBlock.day}</div>
    `;

    dayBlock.tasks.forEach(slot => {
      const slotEl = document.createElement('div');
      slotEl.className = 'study-slot';
      
      const colorHash = getSubjectColor(slot.subjectId);
      slotEl.style.borderLeftColor = colorHash;

      slotEl.innerHTML = `
        <div>
          <div class="study-title">${slot.subjectName}<span class="xp-badge">+${slot.hours * 10} XP</span></div>
          <div class="study-desc">${slot.details.join(', ')}</div>
        </div>
        <div class="study-duration">${slot.hours} ${slot.hours === 1 ? 'hr' : 'hrs'}</div>
      `;

      // Setup click handle to trigger check-in modal
      slotEl.addEventListener('click', () => {
        openStudyActionModal(slot.subjectId, slot.subjectName, slot.hours, slot.details.join(', '));
      });

      dayEl.appendChild(slotEl);
    });

    container.appendChild(dayEl);
  });
}

function renderScheduleCalendar(schedule) {
  const container = document.getElementById('schedule-container');
  container.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'calendar-grid';

  // We plan for exactly 7 days
  const dayLabels = ['today', 'tomorrow', 'next day', 'day 4', 'day 5', 'day 6', 'day 7'];

  dayLabels.forEach(dayName => {
    const col = document.createElement('div');
    col.className = 'calendar-column';
    
    col.innerHTML = `
      <div class="calendar-col-header">${dayName}</div>
    `;

    const dayData = schedule.find(d => d.day === dayName);

    if (dayData && dayData.tasks.length > 0) {
      dayData.tasks.forEach(slot => {
        const card = document.createElement('div');
        card.className = 'calendar-slot-card';
        
        const colorHash = getSubjectColor(slot.subjectId);
        card.style.borderLeftColor = colorHash;

        card.innerHTML = `
          <div class="calendar-slot-title">
            <span>${slot.subjectName}</span>
            <span class="xp-badge">+${slot.hours * 10} XP</span>
          </div>
          <div class="calendar-slot-duration">${slot.hours} ${slot.hours === 1 ? 'hr' : 'hrs'}</div>
        `;

        card.addEventListener('click', () => {
          openStudyActionModal(slot.subjectId, slot.subjectName, slot.hours, slot.details.join(', '));
        });

        col.appendChild(card);
      });
    } else {
      // Free Day card placeholder
      const freeCard = document.createElement('div');
      freeCard.className = 'calendar-free-card';
      freeCard.textContent = 'Free Day 🌴';
      col.appendChild(freeCard);
    }

    grid.appendChild(col);
  });

  container.appendChild(grid);
}

function renderTasks(tasks, atRiskTasks) {
  const container = document.getElementById('tasks-container');
  container.innerHTML = '';

  if (tasks.length === 0) {
    container.innerHTML = `<div style="text-align: center; color: var(--text-dark); padding: 1.5rem 0; font-size: 0.9rem;">No active tasks. Click "+ Add Task" to start!</div>`;
    return;
  }

  tasks.forEach(task => {
    const isAtRisk = atRiskTasks.find(a => a.id === task.id);
    const taskEl = document.createElement('div');
    taskEl.className = `task-item ${task.completed ? 'completed' : ''}`;

    taskEl.innerHTML = `
      <div class="task-checkbox-container">
        <input type="checkbox" class="task-checkbox" ${task.completed ? 'checked' : ''} data-id="${task.id}">
        <div>
          <div class="task-title-text">${task.title}<span class="xp-badge">+${task.totalHoursNeeded * 10} XP</span></div>
          ${isAtRisk ? `<div class="at-risk-badge">⚠️ Misses deadline by ${isAtRisk.unscheduledHours} hrs</div>` : ''}
        </div>
      </div>
      <div style="display: flex; align-items: center; gap: 0.8rem;">
        <div class="task-meta">
          <span>${task.totalHoursNeeded}h needed</span>
          <span style="color: ${task.daysRemaining <= 3 ? 'var(--danger)' : 'var(--text-muted)'}">${task.daysRemaining}d left</span>
        </div>
        <button class="delete-btn task-del-btn" data-id="${task.id}">🗑️</button>
      </div>
    `;

    // Handle check toggle
    taskEl.querySelector('.task-checkbox').addEventListener('change', (e) => {
      task.completed = e.target.checked;
      saveState(state);
      updateAndRender();
      
      appendConsoleEntry('observe', `Checked task: "${task.title}" as ${task.completed ? 'completed' : 'incomplete'}.`);
      appendConsoleEntry('action', 'Recalculated scheduling priority weights.');
    });

    // Handle delete click
    taskEl.querySelector('.task-del-btn').addEventListener('click', async () => {
      const confirmed = await showCustomConfirm("Delete Task", `Are you sure you want to delete the task "${task.title}"?`);
      if (confirmed) {
        deleteTask(state, task.id);
        updateAndRender();
        appendConsoleEntry('observe', `Student deleted task: "${task.title}".`);
        appendConsoleEntry('action', 'Recalculated schedule and freed up study blocks.');
      }
    });

    container.appendChild(taskEl);
  });
}

function renderSubjects(subjects) {
  const container = document.getElementById('subjects-container');
  container.innerHTML = '';

  if (subjects.length === 0) {
    container.innerHTML = `<div style="grid-column: span 2; text-align: center; color: var(--text-dark); padding: 1rem 0; font-size: 0.9rem;">No subjects tracked. Click "+ Add Subject" to start!</div>`;
    return;
  }

  subjects.forEach(subject => {
    const gradeClass = subject.grade >= 85 ? 'grade-high' : subject.grade >= 75 ? 'grade-mid' : 'grade-low';
    const subEl = document.createElement('div');
    subEl.className = 'subject-tag';
    subEl.innerHTML = `
      <div class="subject-info">
        <h4>${subject.name}</h4>
        <span>Diff: ${subject.difficulty}/5</span>
      </div>
      <div class="subject-grade ${gradeClass}">${subject.grade}%</div>
      <button class="delete-btn sub-del-btn" data-id="${subject.id}">🗑️</button>
    `;

    // Handle delete click
    subEl.querySelector('.sub-del-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      const confirmMsg = `Are you sure you want to delete "${subject.name}"?\nThis will also cascade-delete all tasks associated with this subject!`;
      const confirmed = await showCustomConfirm("Delete Subject", confirmMsg);
      if (confirmed) {
        deleteSubject(state, subject.id);
        updateAndRender();
        appendConsoleEntry('observe', `Student deleted subject: "${subject.name}".`);
        appendConsoleEntry('action', `Cascade-deleted all tasks associated with "${subject.name}". Recalculated schedule.`);
      }
    });

    container.appendChild(subEl);
  });
}

function renderWeights(weights, subjects) {
  const container = document.getElementById('weights-container');
  container.innerHTML = '';

  let hasWeights = false;
  for (const subId in weights) {
    hasWeights = true;
    const subject = subjects.find(s => s.id === subId);
    const subName = subject ? subject.name : subId;
    const weightVal = weights[subId];

    const weightEl = document.createElement('div');
    weightEl.className = 'weight-item';
    weightEl.innerHTML = `
      <span class="weight-name">${subName} Multiplier</span>
      <span class="weight-value" style="color: ${weightVal > 1.0 ? '#a5b4fc' : 'var(--text-muted)'}">x${weightVal.toFixed(1)}</span>
    `;
    container.appendChild(weightEl);
  }

  if (!hasWeights) {
    container.innerHTML = `<div style="text-align: center; color: var(--text-dark); font-size: 0.8rem;">No active subject weights.</div>`;
  }
}

function renderBattery(schedule, dailyHours) {
  let totalScheduled = 0;
  schedule.slice(0, 5).forEach(day => {
    day.tasks.forEach(task => {
      totalScheduled += task.hours;
    });
  });

  const totalBudget = dailyHours * 5;
  const saturationPercent = totalBudget > 0 ? Math.min(100, Math.round((totalScheduled / totalBudget) * 100)) : 0;

  const bar = document.getElementById('battery-bar');
  const status = document.getElementById('battery-status');
  const hoursText = document.getElementById('battery-hours-text');
  const percentText = document.getElementById('battery-percentage-text');

  bar.style.width = `${saturationPercent}%`;
  hoursText.textContent = `Allocated: ${totalScheduled} hrs / ${totalBudget} hrs weekly budget`;
  percentText.textContent = `${saturationPercent}% Cap`;

  if (saturationPercent >= 85) {
    status.textContent = 'Critically Saturated';
    status.style.color = 'var(--danger)';
    bar.style.backgroundColor = 'var(--danger)';
  } else if (saturationPercent >= 65) {
    status.textContent = 'High Saturation';
    status.style.color = 'var(--warning)';
    bar.style.backgroundColor = 'var(--warning)';
  } else {
    status.textContent = 'Optimal Schedule';
    status.style.color = 'var(--success)';
    bar.style.backgroundColor = 'var(--success)';
  }
}

function renderUserStats() {
  document.getElementById('streak-count').textContent = state.streak;
  document.getElementById('user-level').textContent = state.level;
  
  const xpNeeded = state.level * 100;
  document.getElementById('xp-text').textContent = `${state.xp}/${xpNeeded} XP`;
  
  const percent = Math.min(100, Math.round((state.xp / xpNeeded) * 100));
  document.getElementById('xp-progress-bar').style.width = `${percent}%`;
}

function appendConsoleEntry(phase, text) {
  const consoleBox = document.getElementById('monologue-console');
  const entry = document.createElement('div');
  entry.className = 'console-entry';

  let emoji = '';
  let label = '';
  if (phase === 'observe') {
    emoji = '👁️';
    label = 'Observe';
  } else if (phase === 'think') {
    emoji = '💭';
    label = 'Thought';
  } else if (phase === 'action') {
    emoji = '⚙️';
    label = 'Action';
  }

  entry.innerHTML = `
    <div class="entry-header header-${phase}">${emoji} ${label}</div>
    <div class="entry-content">${text}</div>
  `;

  consoleBox.appendChild(entry);
  consoleBox.scrollTop = consoleBox.scrollHeight;
}

function getSubjectColor(subjectId) {
  if (subjectId === 'ai-prog') return 'var(--primary)';
  if (subjectId === 'elective') return 'var(--warning)';
  if (subjectId === 'ethics') return 'var(--success)';
  
  let hash = 0;
  for (let i = 0; i < subjectId.length; i++) {
    hash = subjectId.charCodeAt(i) + ((hash << 5) - hash);
  }
  const colors = ['#f43f5e', '#06b6d4', '#a855f7', '#ec4899', '#14b8a6', '#eab308'];
  return colors[Math.abs(hash) % colors.length];
}

function setControlsDisabled(disabled) {
  const buttons = [
    'btn-sim-grade', 'btn-sim-missed', 'btn-sim-exam',
    'send-query-btn', 'btn-reset', 'daily-hours-slider',
    'btn-add-task-open', 'btn-add-subject-open',
    'btn-view-list', 'btn-view-calendar'
  ];
  buttons.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = disabled;
  });

  const inputs = ['custom-query-input', 'api-key-input'];
  inputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = disabled;
  });

  document.querySelectorAll('.task-checkbox, .delete-btn, .study-slot, .calendar-slot-card').forEach(el => {
    if (disabled) {
      el.style.pointerEvents = 'none';
      el.style.opacity = '0.6';
    } else {
      el.style.pointerEvents = 'auto';
      el.style.opacity = '1';
    }
  });

  const indicator = document.getElementById('agent-status-indicator');
  if (disabled) {
    indicator.textContent = '● Thinking...';
    indicator.style.color = 'var(--warning)';
  } else {
    indicator.textContent = '● Idle';
    indicator.style.color = 'var(--success)';
  }
}

async function runScenario(scenarioType, customText = '') {
  setControlsDisabled(true);

  const result = await triggerAgent(scenarioType, state, customText, (phase, text) => {
    appendConsoleEntry(phase, text);
  });

  state = result.nextState;
  saveState(state);

  document.getElementById('daily-hours-slider').value = state.dailyHours;
  document.getElementById('daily-hours-val').textContent = `${state.dailyHours} hrs`;

  updateAndRender();

  appendConsoleEntry('action', `Agent Recommendation: "${result.recommendation}"`);

  setControlsDisabled(false);
}

// Custom Modal Confirm Handler
function showCustomConfirm(title, message, yesText = "Yes, Delete") {
  return new Promise((resolve) => {
    const modal = document.getElementById('modal-confirm');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const yesBtn = document.getElementById('btn-confirm-yes');
    const noBtn = document.getElementById('btn-confirm-no');

    titleEl.textContent = title;
    msgEl.textContent = message;
    yesBtn.textContent = yesText;
    modal.style.display = 'flex';

    const cleanup = (result) => {
      modal.style.display = 'none';
      const newYes = yesBtn.cloneNode(true);
      const newNo = noBtn.cloneNode(true);
      yesBtn.parentNode.replaceChild(newYes, yesBtn);
      noBtn.parentNode.replaceChild(newNo, noBtn);
      resolve(result);
    };

    const newYes = document.getElementById('btn-confirm-yes');
    const newNo = document.getElementById('btn-confirm-no');

    newYes.addEventListener('click', () => cleanup(true));
    newNo.addEventListener('click', () => cleanup(false));
    modal.addEventListener('click', (e) => { if (e.target === modal) cleanup(false); });
  });
}

// Check-in Modal Handler
function openStudyActionModal(subjectId, subjectName, hours, detailsText) {
  activeSubjectId = subjectId;
  activeSubjectName = subjectName;
  activeHours = hours;
  activeDetails = detailsText;

  document.getElementById('study-modal-subject').textContent = subjectName;
  document.getElementById('study-modal-desc').textContent = `Reviewing: ${detailsText}`;
  document.getElementById('study-modal-duration').textContent = `Planned duration: ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  
  // Set modal subject highlight color
  const subjectColor = getSubjectColor(subjectId);
  document.getElementById('study-modal-subject').style.color = subjectColor;

  document.getElementById('modal-study-action').style.display = 'flex';
}

// Pomodoro Timer Modals
function openTimerModal(subjectId, subjectName, hours, detailsText) {
  activeTimerSubjectId = subjectId;
  activeTimerHours = hours;

  document.getElementById('timer-modal-title').textContent = `Focus Session: ${subjectName}`;
  document.getElementById('timer-modal-task').textContent = `Current target: ${detailsText}`;
  
  const display = document.getElementById('timer-display');
  
  timerSeconds = 25 * 60; 
  display.textContent = '25:00';
  display.style.color = getSubjectColor(subjectId);

  // Bind double click for quick testing
  display.addEventListener('dblclick', () => {
    timerSeconds = 5;
    display.textContent = '00:05';
    appendConsoleEntry('observe', 'Developer shortcut triggered: Timer set to 5 seconds.');
  });

  const btnToggle = document.getElementById('btn-timer-toggle');
  btnToggle.textContent = 'Start';
  timerRunning = false;

  document.getElementById('modal-timer').style.display = 'flex';
}

function toggleTimer() {
  const btnToggle = document.getElementById('btn-timer-toggle');
  
  if (timerRunning) {
    // Pause
    clearInterval(timerInterval);
    timerInterval = null;
    timerRunning = false;
    btnToggle.textContent = 'Resume';
    appendConsoleEntry('observe', 'Focus timer paused.');
  } else {
    // Start/Resume
    timerRunning = true;
    btnToggle.textContent = 'Pause';
    appendConsoleEntry('observe', 'Focus timer started. Study block active.');

    timerInterval = setInterval(() => {
      timerSeconds--;
      
      // Update display
      const mins = Math.floor(timerSeconds / 60).toString().padStart(2, '0');
      const secs = (timerSeconds % 60).toString().padStart(2, '0');
      const timeString = `${mins}:${secs}`;
      
      document.getElementById('timer-display').textContent = timeString;
      document.title = `(${timeString}) Flow State`;

      if (timerSeconds <= 0) {
        clearInterval(timerInterval);
        timerInterval = null;
        timerRunning = false;
        
        // Timer complete!
        playChime();
        document.getElementById('modal-timer').style.display = 'none';
        document.title = "Flow State - Study Assistant";

        // Mutate state
        const { leveledUp, xpEarned } = completeStudyBlock(state, activeTimerSubjectId, activeTimerHours);
        updateAndRender();

        appendConsoleEntry('observe', `🔥 Focus session complete! Completed scheduled block.`);
        appendConsoleEntry('action', `Awarded +${xpEarned} XP. Streak updated to ${state.streak} days.`);
        
        if (leveledUp) {
          appendConsoleEntry('action', `🎉 LEVEL UP! Student reached Level ${state.level}. focus capacity boosted.`);
          triggerLevelUpCelebration(state.level);
        }
      }
    }, 1000);
  }
}

function cancelTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerRunning = false;
  document.getElementById('modal-timer').style.display = 'none';
  document.title = "Flow State - Study Assistant";
  appendConsoleEntry('observe', 'Focus session cancelled.');
}

function playChime() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    // Double Bell Chime
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.3, ctx.currentTime + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.55);
  } catch (e) {
    console.warn("Audio Context chime failed or blocked:", e);
  }
}

// Level Up modal celebration routine
function triggerLevelUpCelebration(level) {
  const modal = document.getElementById('modal-level-up');
  document.getElementById('celeb-level-val').textContent = level;
  
  // Populate confetti container
  const container = document.getElementById('confetti-container');
  container.innerHTML = '';
  
  const colors = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#f43f5e', '#a855f7'];
  
  for (let i = 0; i < 35; i++) {
    const particle = document.createElement('div');
    particle.className = 'confetti-dot';
    
    particle.style.left = `${Math.random() * 100}%`;
    particle.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    particle.style.animationDelay = `${Math.random() * 1.5}s`;
    
    const size = 5 + Math.random() * 7;
    particle.style.width = `${size}px`;
    particle.style.height = `${size}px`;
    
    container.appendChild(particle);
  }
  
  modal.style.display = 'flex';
}

// Clock tick logic
function startClock() {
  const clockEl = document.getElementById('header-clock');
  if (!clockEl) return;

  function updateTime() {
    const options = {
      timeZone: 'Asia/Shanghai', // UTC+8
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    };
    try {
      const formatter = new Intl.DateTimeFormat('en-US', options);
      const parts = formatter.formatToParts(new Date());
      const hour = parts.find(p => p.type === 'hour').value;
      const minute = parts.find(p => p.type === 'minute').value;
      const second = parts.find(p => p.type === 'second').value;
      clockEl.textContent = `${hour}:${minute}:${second} UTC+8`;
    } catch (e) {
      const date = new Date();
      const timeString = date.toTimeString().split(' ')[0];
      clockEl.textContent = `${timeString} UTC+8`;
    }
  }

  updateTime();
  setInterval(updateTime, 1000);
}
