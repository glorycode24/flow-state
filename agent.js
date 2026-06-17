// Flow State AI Agent Controller

/**
 * Triggers the agent to evaluate the state and make adjustments.
 * Supports preset mock scenarios and live Gemini API requests.
 * 
 * @param {string} eventType - 'low_grade' | 'missed_sessions' | 'major_exam' | 'custom'
 * @param {Object} state - The current application state
 * @param {string} customQuery - The user's typed input (only for 'custom')
 * @param {Function} logCallback - Callback to write monologue items (phase, text)
 * @returns {Promise<Object>} The updated state and recommendation message
 */
export async function triggerAgent(eventType, state, customQuery = '', logCallback = () => {}) {
  // Deep copy state to prevent direct mutation before complete execution
  const nextState = JSON.parse(JSON.stringify(state));
  let recommendation = '';

  const log = (phase, text) => logCallback(phase, text);

  if (eventType === 'low_grade') {
    log('observe', 'Scanning gradebook... Found drop in AI Programming to 65%.');
    await sleep(600);
    log('think', 'Difficulty is 4/5. 65% is below passing margin. Upcoming AI Prototype deadline is in 3 days. High risk of failure.');
    await sleep(600);
    log('action', 'Boosting AI Programming priority weight from 1.0 to 1.8. Triggering calendar recalculation.');
    
    // Modify state
    nextState.subjects.find(s => s.id === 'ai-prog').grade = 65;
    nextState.weights['ai-prog'] = 1.8;
    recommendation = "You scored poorly in AI Programming. I've adjusted your study weights so you spend more time on this subject this week.";
    
  } else if (eventType === 'missed_sessions') {
    log('observe', 'Reviewing study logs... Detected 2 missed sessions in the last 48 hours.');
    await sleep(600);
    log('think', 'Total remaining work exceeds scheduled available hours. Student is falling behind on tasks.');
    await sleep(600);
    log('action', 'Recommending increase of study hours from 3 to 4 hours per day to recover.');

    // Add missed entries to studyLog to reflect current state
    nextState.studyLog.unshift(
      { day: 'Today', status: 'missed', subject: 'AI Programming', hours: 2 },
      { day: 'Yesterday', status: 'missed', subject: 'Ethics Essay', hours: 1 }
    );
    // Suggest hours change (UI can update this or let the user confirm)
    nextState.dailyHours = 4;
    recommendation = "You are falling behind on assignments. Consider studying 30 minutes to 1 hour more each day. I've increased your daily hours budget to 4 hours to help you catch up.";

  } else if (eventType === 'major_exam') {
    log('observe', 'Scanning syllabi... New major exam detected for Elective Review.');
    await sleep(600);
    log('think', 'Exam is a high-stakes task due next week. Standard homework routines are insufficient.');
    await sleep(600);
    log('action', 'Added "Elective Exam Preparation" task (4 hours, due in 5 days) and boosted Elective Review weight to 2.0.');

    // Add task if it doesn't exist
    if (!nextState.tasks.some(t => t.id === 't_exam')) {
      nextState.tasks.push({
        id: 't_exam',
        title: 'Elective Exam Preparation',
        subjectId: 'elective',
        daysRemaining: 5,
        totalHoursNeeded: 4,
        completed: false
      });
    }
    nextState.weights['elective'] = 2.0;
    recommendation = "A major exam has been scheduled. I've added a dedicated preparation task and increased your study priority for the Elective Review.";

  } else if (eventType === 'daily_briefing') {
    if (!state.geminiApiKey) {
      // Offline fallback: rule-based greeting
      const streak = state.streak || 0;
      const activeTasks = state.tasks.filter(t => !t.completed);
      const activeSubjects = state.subjects;
      
      log('observe', `System startup. Active study streak is ${streak} days. Pending tasks: ${activeTasks.length}.`);
      await sleep(500);
      
      // Find urgent task or low grade
      let urgentTask = null;
      let minDays = Infinity;
      activeTasks.forEach(t => {
        if (t.daysRemaining < minDays) {
          minDays = t.daysRemaining;
          urgentTask = t;
        }
      });
      
      let lowGradeSub = null;
      activeSubjects.forEach(s => {
        if (s.grade < 75) {
          lowGradeSub = s;
        }
      });
      
      let thoughtMsg = '';
      if (urgentTask && minDays <= 3) {
        thoughtMsg = `Critical task "${urgentTask.title}" is due in ${minDays} days. Priority weight is boosted.`;
      } else if (lowGradeSub) {
        thoughtMsg = `Subject "${lowGradeSub.name}" is currently at ${lowGradeSub.grade}%. High-priority review is recommended to protect your GPA.`;
      } else {
        thoughtMsg = `Workload is balanced. Main target is to progress on active milestones.`;
      }
      
      log('think', `Analyzing schedule... ${thoughtMsg}`);
      await sleep(500);
      
      // Action recommendation
      let actionMsg = '';
      if (activeTasks.length > 0) {
        const primaryTask = activeTasks[0];
        const sub = activeSubjects.find(s => s.id === primaryTask.subjectId);
        const subName = sub ? sub.name : 'your study subject';
        actionMsg = `Schedule calculated. Focus on "${subName}" today to earn +${primaryTask.totalHoursNeeded * 10} XP. Let's keep the streak alive!`;
      } else {
        actionMsg = `All tasks completed! Enjoy a free day or add new subjects/tasks to keep leveling up.`;
      }
      
      log('action', actionMsg);
      recommendation = "Daily briefing loaded successfully.";
      
    } else {
      // Live Gemini daily briefing
      log('observe', 'System startup. Fetching proactive daily briefing from Gemini AI...');
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${state.geminiApiKey}`;
        
        const systemPrompt = `You are "Flow State" — an empathetic agentic AI study buddy.
Analyze the student's current workload, grades, and streak, and generate a proactive daily briefing.
You must respond ONLY with a JSON object matching this schema:
{
  "thoughts": [
    "Observe: [Short greeting summarizing streak, tasks, and status]",
    "Thought: [Short analysis of deadlines, grades, or schedule saturation]",
    "Action: [Empathetic recommendation for today's focus]"
  ],
  "recommendation": "Brief welcoming intro message for the student..."
}
Make the Observe, Thought, and Action punchy, professional, and matching the Monologue Console style.`;

        const userContent = `
Current State:
- Subjects: ${JSON.stringify(state.subjects)}
- Active Tasks: ${JSON.stringify(state.tasks)}
- Daily Hour Budget: ${state.dailyHours}
- Study Streak: ${state.streak} days
- Level: ${state.level} (XP: ${state.xp})
- Recent Logs: ${JSON.stringify(state.studyLog)}

Generate the startup daily briefing in JSON format.`;

        const requestBody = {
          contents: [{ parts: [{ text: systemPrompt + "\n\n" + userContent }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: {
                thoughts: {
                  type: "ARRAY",
                  items: { type: "STRING" },
                  description: "Exactly three strings: first must start with 'Observe: ', second with 'Thought: ', third with 'Action: '"
                },
                recommendation: { type: "STRING" }
              },
              required: ["thoughts", "recommendation"]
            }
          }
        };

        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        const result = JSON.parse(text.trim());
        
        for (const item of result.thoughts) {
          let phase = 'think';
          let cleanText = item;
          if (item.toLowerCase().startsWith('observe:')) {
            phase = 'observe';
            cleanText = item.substring(8).trim();
          } else if (item.toLowerCase().startsWith('thought:')) {
            phase = 'think';
            cleanText = item.substring(8).trim();
          } else if (item.toLowerCase().startsWith('action:')) {
            phase = 'action';
            cleanText = item.substring(7).trim();
          }
          
          log(phase, cleanText);
          await sleep(400);
        }
        
        recommendation = result.recommendation || "Welcome back!";
      } catch (err) {
        console.error("Failed to fetch live briefing:", err);
        log('action', `Briefing API Error: ${err.message}. Falling back to offline daily briefing.`);
        
        const streak = state.streak || 0;
        log('observe', `System startup. Active study streak is ${streak} days.`);
        await sleep(400);
        log('think', `Using offline planning engine fallback.`);
        await sleep(400);
        log('action', `Focus on your most urgent task to build XP and extend your streak.`);
        recommendation = "Welcome back to your study planner!";
      }
    }
  } else if (eventType === 'custom') {
    if (!state.geminiApiKey) {
      // Offline fallback for custom queries
      log('observe', `Processing custom offline query: "${customQuery}"`);
      await sleep(500);
      log('think', 'No API key provided. Using offline semantic matching rules.');
      await sleep(500);

      const queryLower = customQuery.toLowerCase();
      if (queryLower.includes('relax') || queryLower.includes('less hours') || queryLower.includes('tired') || queryLower.includes('bawasan')) {
        log('action', 'Adjusting daily hours budget to 2 hours to prevent burnout.');
        nextState.dailyHours = 2;
        recommendation = "I noticed you're feeling tired or want to relax. I have scaled down your daily study budget to 2 hours and updated your plan.";
      } else if (queryLower.includes('busy') || queryLower.includes('busy day') || queryLower.includes('dinner') || queryLower.includes('practice')) {
        log('action', 'Restructuring priority. Shuffling tasks to accommodate schedule conflict.');
        nextState.weights['ai-prog'] = 1.5;
        recommendation = "Adjusted study priority to make sure you finish urgent tasks around your busy schedule.";
      } else {
        log('action', 'Maintaining current plan. (Tip: Enter a Gemini API Key on the right to unlock live AI responses!)');
        recommendation = `Mock Response: I've noted your comment "${customQuery}". To get real AI analysis, please supply a Gemini API Key in the settings panel.`;
      }
    } else {
      // Live Gemini API Call
      log('observe', `Sending current state and query "${customQuery}" to Gemini...`);
      try {
        const response = await callGeminiAPI(state.geminiApiKey, state, customQuery);
        
        // Log thoughts returned from the API
        if (response.thoughts && Array.isArray(response.thoughts)) {
          for (const thought of response.thoughts) {
            log('think', thought);
            await sleep(400);
          }
        }
        
        log('action', 'Applying Gemini AI recommendations and recalculating schedule.');
        
        // Apply weights from API
        if (response.updatedWeights) {
          for (const key in response.updatedWeights) {
            if (nextState.weights[key] !== undefined) {
              nextState.weights[key] = parseFloat(response.updatedWeights[key]);
            }
          }
        }

        // Apply hours from API
        if (response.updatedDailyHours) {
          nextState.dailyHours = parseInt(response.updatedDailyHours);
        }

        recommendation = response.recommendation || "Gemini adjusted your plan successfully.";
      } catch (err) {
        console.error("Gemini API Error:", err);
        log('action', `API Error: ${err.message}. Reverting to offline logic.`);
        recommendation = `Failed to contact Gemini: ${err.message}. Please verify your API key and network connection.`;
      }
    }
  }

  return { nextState, recommendation };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Makes an HTTP fetch request directly to the Gemini API using JSON Schema for structured output.
 */
async function callGeminiAPI(apiKey, state, query) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
  
  const systemPrompt = `You are "Flow State" — an empathetic agentic AI study buddy. 
Your goal is to analyze the student's current workload, grades, study habits, and recent message, and adjust the study weights or budgets to optimize their schedule.

You must respond ONLY with a JSON object matching this schema:
{
  "thoughts": ["Observation...", "Thought...", "Action..."],
  "recommendation": "Explanation of changes to the student...",
  "updatedWeights": {
    "ai-prog": 1.0,
    "elective": 1.0,
    "ethics": 1.0
  },
  "updatedDailyHours": 3
}

Always return all fields. The thoughts list should walk through your observation, thought process, and final action like a professional agent monologue.`;

  const userContent = `
Current State:
- Subjects: ${JSON.stringify(state.subjects)}
- Active Tasks: ${JSON.stringify(state.tasks)}
- Study Weights: ${JSON.stringify(state.weights)}
- Daily Study Budget (Hours): ${state.dailyHours}
- Recent Study Logs: ${JSON.stringify(state.studyLog)}

Student Input: "${query}"

What adjustments should we make? Respond strictly in the JSON schema format.`;

  const requestBody = {
    contents: [
      {
        parts: [
          { text: systemPrompt + "\n\n" + userContent }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: {
          thoughts: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "List of thoughts: Observation, Thought, Action"
          },
          recommendation: {
            type: "STRING",
            description: "Empathetic message explaining the changes to the user"
          },
          updatedWeights: {
            type: "OBJECT",
            properties: {
              "ai-prog": { type: "NUMBER" },
              "elective": { type: "NUMBER" },
              "ethics": { type: "NUMBER" }
            },
            description: "New relative priority weights (normally between 0.5 and 3.0)"
          },
          updatedDailyHours: {
            type: "NUMBER",
            description: "New daily study budget in hours"
          }
        },
        required: ["thoughts", "recommendation"]
      }
    }
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });

  if (!response.ok) {
    const errorData = await response.json();
    throw new Error(errorData.error?.message || `HTTP status ${response.status}`);
  }

  const responseData = await response.json();
  const text = responseData.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error("Empty response from Gemini model.");
  }

  try {
    return JSON.parse(text.trim());
  } catch (e) {
    console.error("Failed to parse Gemini response text as JSON:", text);
    throw new Error("Invalid JSON returned from model.");
  }
}
