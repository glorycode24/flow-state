// Flow State AI Study Planner Scheduler Engine

/**
 * Generates a study schedule based on the user state.
 * @param {Object} state - The current application state.
 * @returns {Object} { schedule: Array, atRiskTasks: Array }
 */
export function generateSchedule(state) {
  // Deep clone tasks to keep track of remaining hours to be scheduled
  const unscheduledTasks = state.tasks
    .filter(t => !t.completed)
    .map(t => ({ ...t, remainingHours: t.totalHoursNeeded }));

  const schedule = [];
  const maxDays = 7; // Plan for the upcoming week

  for (let dayIndex = 0; dayIndex < maxDays; dayIndex++) {
    const dayTasks = [];
    let hoursLeft = state.dailyHours;

    // We loop to allocate study blocks for the day
    while (hoursLeft > 0 && unscheduledTasks.some(t => t.remainingHours > 0)) {
      // Filter tasks that are active (still need scheduling)
      const activeTasks = unscheduledTasks.filter(t => t.remainingHours > 0);
      if (activeTasks.length === 0) break;

      // Calculate dynamic priority for each task relative to this simulated day
      activeTasks.forEach(task => {
        const subject = state.subjects.find(s => s.id === task.subjectId);
        const difficulty = subject ? subject.difficulty : 3;
        const weight = state.weights[task.subjectId] || 1.0;
        
        // Days remaining relative to the current simulated day
        const daysLeft = task.daysRemaining - dayIndex;

        if (daysLeft <= 0) {
          // Task is overdue or due today! Set massive priority so it gets scheduled immediately
          task.currentPriority = 1000 + Math.abs(daysLeft) * 100 + (difficulty * weight);
        } else {
          // Standard priority formula
          task.currentPriority = (difficulty * weight) / daysLeft;
        }
      });

      // Sort tasks by priority descending
      activeTasks.sort((a, b) => b.currentPriority - a.currentPriority);

      const bestTask = activeTasks[0];
      let hoursToSchedule = Math.min(bestTask.remainingHours, hoursLeft);

      // To maintain healthy study habits, limit single subject blocks to 2 hours 
      // if there are other different subjects that need study.
      const hasOtherSubjects = activeTasks.some(t => t.subjectId !== bestTask.subjectId);
      if (hoursToSchedule > 2 && hasOtherSubjects) {
        hoursToSchedule = 2;
      }

      // Record study session
      const existingSlot = dayTasks.find(s => s.subjectId === bestTask.subjectId);
      if (existingSlot) {
        existingSlot.hours += hoursToSchedule;
        if (!existingSlot.details.includes(bestTask.title)) {
          existingSlot.details.push(bestTask.title);
        }
      } else {
        const subject = state.subjects.find(s => s.id === bestTask.subjectId);
        dayTasks.push({
          subjectId: bestTask.subjectId,
          subjectName: subject ? subject.name : 'Study Block',
          hours: hoursToSchedule,
          details: [bestTask.title]
        });
      }

      bestTask.remainingHours -= hoursToSchedule;
      hoursLeft -= hoursToSchedule;
    }

    if (dayTasks.length > 0) {
      let dayLabel = '';
      if (dayIndex === 0) dayLabel = 'today';
      else if (dayIndex === 1) dayLabel = 'tomorrow';
      else if (dayIndex === 2) dayLabel = 'next day';
      else dayLabel = `day ${dayIndex + 1}`;

      schedule.push({
        day: dayLabel,
        tasks: dayTasks
      });
    }

    // Stop scheduling early if all tasks are allocated
    if (!unscheduledTasks.some(t => t.remainingHours > 0)) {
      break;
    }
  }

  // Find any tasks that could not be fully scheduled due to lack of time
  const atRiskTasks = unscheduledTasks
    .filter(t => t.remainingHours > 0)
    .map(t => {
      const daysLeft = t.daysRemaining;
      return {
        id: t.id,
        title: t.title,
        subjectId: t.subjectId,
        daysRemaining: t.daysRemaining,
        unscheduledHours: t.remainingHours,
        severity: daysLeft <= 1 ? 'critical' : daysLeft <= 3 ? 'warning' : 'info'
      };
    });

  return {
    schedule,
    atRiskTasks
  };
}
