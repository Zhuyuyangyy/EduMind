// Teacher-facing English templates, not curriculum quotations. Equations and IDs stay unchanged.
const EXAMPLES = {
  E0: ['Solve: x + 5 = 12. Explain the equality property used.', 'Subtract 5 from both sides: x = 7. Check: 7 + 5 = 12.'],
  E1: ['Notebooks cost 3 yuan each. A student pays 20 yuan and receives 2 yuan change. How many notebooks did the student buy?', 'Let x be the number of notebooks. 3x + 2 = 20; 3x = 18; x = 6. Check: 6 is a positive integer and 3(6) + 2 = 20. Answer: 6 notebooks.'],
  E2: ['Solve: 5x − 3 = 2x + 9', 'Add 3 and subtract 2x on both sides: 3x = 12. Divide by 3: x = 4.'],
  E3: ['Solve: (x + 1)/2 − (2x − 1)/3 = 1', 'Multiply both sides by 6: 3(x + 1) − 2(2x − 1) = 6; 3x + 3 − 4x + 2 = 6; −x = 1; x = −1.'],
  E4: ['Giving each student 3 exercise books leaves 20 books. Giving each student 4 books would require 25 more books. How many students are there?', 'Let x be the number of students. 3x + 20 = 4x − 25; x = 45. Check: 3(45) + 20 = 155 and 4(45) − 25 = 155. Answer: 45 students.'],
  E5: ['Team A can finish a job in 12 days and team B in 18 days. They work together, then A leaves and B works alone for 3 days. How many days did they work together?', 'Let x be the days together. x/12 + x/18 + 3/18 = 1. Multiply by 36: 3x + 2x + 6 = 36; x = 6. Check: 6/12 + 6/18 = 5/6. Answer: 6 days.'],
}
const HOMEWORK = {
  'HW-B1': ['Solve: 2x + 3 = 11', 'x = 4', 'Subtract 3: 2x = 8. Divide by 2: x = 4.'],
  'HW-B2': ['Solve: 3x − 7 = x + 5', 'x = 6', 'Subtract x and add 7: 2x = 12; x = 6.'],
  'HW-B3': ['Is x = 3 a solution of 4x − 5 = 7? Check by substitution.', 'Yes', '4(3) − 5 = 7, so x = 3 is a solution.'],
  'HW-B4': ['Solve: 5(x − 2) = 15', 'x = 5', 'Divide by 5: x − 2 = 3; x = 5.'],
  'HW-I1': ['Solve: 3(x + 2) − 2(x − 1) = 12', 'x = 4', 'Expand: 3x + 6 − 2x + 2 = 12; x + 8 = 12; x = 4.'],
  'HW-I2': ['Solve: (2x − 1)/3 = (x + 2)/4', 'x = 2', 'Multiply by 12: 4(2x − 1) = 3(x + 2); 8x − 4 = 3x + 6; 5x = 10; x = 2.'],
  'HW-I3': ['A class has 48 students. There are 6 more boys than girls. How many boys are there?', '27 students', 'Let x be the number of boys. x + (x − 6) = 48; 2x = 54; x = 27. Check: 27 boys and 21 girls total 48.'],
  'HW-I4': ['An item sells for 120 yuan at 80% of its marked price. What is the marked price?', '150 yuan', 'Let x be the marked price. 0.8x = 120; x = 150.'],
  'HW-E1': ['Two vehicles start 360 km apart and travel toward each other at 80 km/h and 40 km/h. When will they meet?', '3 hours', 'Let x be the time in hours. 80x + 40x = 360; 120x = 360; x = 3. The positive time is reasonable.'],
  'HW-E2': ['Solve: (x − 1)/2 − (x + 2)/3 = 1 − (x − 3)/6', 'x = 8', 'Multiply every term by 6: 3(x − 1) − 2(x + 2) = 6 − (x − 3); x − 7 = 9 − x; 2x = 16; x = 8.'],
  'HW-E3': ['The solution of 2x + a = 5 is x = 1. Find a.', 'a = 3', 'Substitute x = 1: 2 + a = 5; a = 3.'],
  'HW-E4': ['Seating 45 students per bus leaves 15 students without seats. Seating 60 per bus fills all but one bus. How many buses and students are there?', '5 buses, 240 students', 'Let x be the number of buses. 45x + 15 = 60(x − 1); 15x = 75; x = 5. Students: 45(5) + 15 = 240. Both counts are positive integers.'],
}
const DIAGNOSTICS = {
  'PRE-1': ['Which is an equation? A. 3x − 1  B. 2 + 3 = 5  C. x + 2 = 7  D. x > 3', 'C'],
  'PRE-2': ['Is x = 2 a solution of 3x − 1 = 5? Answer Yes or No.', 'Yes'],
  'PRE-3': ['If a = b, which transformation is always valid? A. a + 2 = b − 2  B. 3a = 3b  C. a/c = b/c  D. a − 1 = b + 1', 'B'],
  'PRE-4': ['Solve: x − 4 = 6, x = ?', 10],
  'PRE-5': ['Solve: 2x + 1 = 9, x = ?', 4],
  'MID-1': ['Solve: 4x − 3 = 2x + 7, x = ?', 5],
  'MID-2': ['Solve: 2(x − 3) = x + 1, x = ?', 7],
  'MID-3': ['Solve: x/2 − 1 = (x − 2)/3, x = ?', 2],
  'MID-4': ['A student rewrites 3x + 5 = 2x as 3x + 2x = −5. Is this step correct? Answer Yes or No.', 'No', 'Subtract 2x from both sides: 3x − 2x = −5; x = −5.'],
  'POST-1': ['Solve: (x + 3)/2 − 1 = (2x + 1)/5, x = ?', -3],
  'POST-2': ['A worker completes a job in 10 days; another in 15 days. How many days do they need together?', 6],
  'POST-3': ['An item is marked up 50% above cost, then sold at 80% of that price, yielding a 40 yuan profit. What is the cost?', 200],
  'POST-4': ['A class size x is modeled by 3x + 2 = 30. Is its solution a valid number of students? Answer Yes or No.', 'No', '3x = 28; x = 28/3 is not a positive integer. Check the model.'],
}
export const tierEnglish = {
  basic: ['Foundation', 'Practice equality properties and basic linear equations'],
  improve: ['Developing', 'Solve equations with parentheses and fractions; model simple contexts'],
  extend: ['Extension', 'Model multi-step contexts and check reasonableness'],
}
export const phaseEnglish = {
  pre: ['Before lesson', 'Check prior knowledge of equations and equality properties'],
  mid: ['During lesson', 'Check solving steps, signs, parentheses and denominators'],
  post: ['After lesson', 'Check modeling and the reasonableness of solutions'],
}

export function localizeAnswerItem(item, language, kind) {
  if (language !== 'en') return item
  const data = (kind === 'example' ? EXAMPLES : kind === 'homework' ? HOMEWORK : DIAGNOSTICS)[item.id]
  if (!data) return item
  if (kind === 'example') [item.problem, item.solution] = data
  if (kind === 'homework') [item.problem, item.answer, item.solution] = data
  if (kind === 'diagnostic') {
    [item.question, item.answer] = data
    if (data[2]) item.explanation = data[2]
  }
  return item
}
export function bilingualReferences(items, kind) {
  return [...items, ...items.map(item => localizeAnswerItem(structuredClone(item), 'en', kind))]
}
export function localizeLessonBody(body, input) {
  if (input.language !== 'en') return body
  const objectives = [
    ['Knowledge and modeling', 'Represent a real-world situation with a one-variable linear equation.'],
    ['Conceptual understanding', 'Explain a solution and check it by substitution; estimate before solving.'],
    ['Procedural fluency', 'Use equality properties to solve linear equations, including parentheses and fractions.'],
    ['Mathematical modeling', 'Check solutions against the context and compare arithmetic and algebraic approaches.'],
  ]
  const keyPoints = ['Equality properties justify each solving step.', 'Clear denominators, expand, collect terms and isolate the variable.', 'Identify equal quantities in real-world contexts.']
  const difficulties = [
    ['Translate words into equal quantities.', 'Use a diagram or table to identify known and unknown quantities.'],
    ['Avoid sign errors and multiply every term when clearing denominators.', 'State the equality property at each step; check in the original equation.'],
    ['Check whether the solution fits the context.', 'Include substitution and a context check in every worked example.'],
  ]
  const activities = [
    ['Launch', 'Notebooks: arithmetic and algebra', 'Use the 20 yuan payment, 2 yuan change and 3 yuan price to compare arithmetic and equation approaches.'],
    ['Explore', 'Balance and equality properties', 'Use a balance model to explore equal operations on both sides; division requires a nonzero divisor.'],
    ['Worked examples', 'Justify each solving step', 'Model a solution, then have students solve equations with parentheses and fractions and check with a partner.'],
    ['Model', 'Distributing exercise books', 'Identify equal quantities, write and solve an equation, then discuss whether the result is reasonable.'],
    ['Reflect', 'Solving checklist', 'Build a read–define–model–solve–check–answer checklist and identify one likely error.'],
  ]
  body.objectives.forEach((item, i) => { if (objectives[i]) [item.dimension, item.text] = objectives[i] })
  body.keyPoints.forEach((item, i) => { if (keyPoints[i]) item.text = keyPoints[i] })
  body.difficulties.forEach((item, i) => {
    if (difficulties[i]) [item.text, item.strategy] = difficulties[i]
    else { item.text = `Learner misconception: ${input.learnerProfile.commonMistakes?.[i - 3] || ''}`; item.strategy = 'Use targeted comparison and error analysis.' }
  })
  body.activities.forEach((item, i) => { if (activities[i]) [item.phase, item.title, item.description] = activities[i] })
  body.examples.forEach(item => localizeAnswerItem(item, 'en', 'example'))
  return body
}
export function generationPrompt(input, task, clauses, fields) {
  return {
    systemPrompt: `You are VeriLesson, a planning assistant for Grade 7–8 mathematics teachers. Generate ${task} in ${input.language === 'en' ? 'English' : 'Simplified Chinese'}. Return JSON only. From AI-generated to teacher-approved. Use only the supplied verified curriculum IDs; otherwise curriculumIds must be [] and unverified true. Never invent or translate curriculum quotations. Use directly stated linear equations where possible. Worked solutions outside the template bank must be a single numeric assignment. ${fields}\nVerified curriculum clauses (original language retained):\n${clauses.filter(clause => clause.verified && clause.text).map(clause => `${clause.id}: ${clause.text}`).join('\n') || 'None. Planned / pending source verification; all curriculum alignment is Unverified.'}`,
    userPrompt: JSON.stringify(input),
  }
}
