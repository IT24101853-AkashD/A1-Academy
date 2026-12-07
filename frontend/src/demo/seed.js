// Sample data for demo mode. Dates are relative to "now" so scheduled classes always stay in the
// future and the admin growth report always has recent sign-ups to show.

export const DEMO_PASSWORD = 'Demo@123';

export const DEMO_ACCOUNTS = [
    { role: 'Admin', email: 'admin@a1academy.demo' },
    { role: 'Teacher', email: 'teacher@a1academy.demo' },
    { role: 'Student', email: 'student@a1academy.demo' },
];

const DAY = 24 * 60 * 60 * 1000;

function at(daysFromNow, hour = 10) {
    const d = new Date(Date.now() + daysFromNow * DAY);
    d.setUTCHours(hour, 0, 0, 0);
    return d.toISOString();
}

function user(id, firstName, lastName, email, role, status, createdDaysAgo) {
    return {
        id, firstName, lastName, email, role, status,
        password: DEMO_PASSWORD,
        phoneNumber: null,
        authProvider: 'Local',
        createdAt: at(-createdDaysAgo),
    };
}

export function createSeed() {
    const users = [
        user(1, 'Ayesha', 'Perera', 'admin@a1academy.demo', 'Admin', 'Active', 120),
        user(2, 'Nimal', 'Silva', 'teacher@a1academy.demo', 'Teacher', 'Active', 90),
        user(3, 'Sarah', 'Fernando', 'sarah.fernando@a1academy.demo', 'Teacher', 'Active', 45),
        user(4, 'Kevin', 'Jayasuriya', 'kevin.j@a1academy.demo', 'Teacher', 'Pending', 3),
        user(5, 'Maya', 'Gunasekara', 'maya.g@a1academy.demo', 'Teacher', 'Pending', 1),
        user(6, 'Ishara', 'Wijesinghe', 'student@a1academy.demo', 'Student', 'Active', 60),
        user(7, 'Ravi', 'Kumar', 'ravi.kumar@a1academy.demo', 'Student', 'Active', 28),
        user(8, 'Amaya', 'Rodrigo', 'amaya.r@a1academy.demo', 'Student', 'Active', 21),
        user(9, 'Tharindu', 'Bandara', 'tharindu.b@a1academy.demo', 'Student', 'Active', 14),
        user(10, 'Dilani', 'Herath', 'dilani.h@a1academy.demo', 'Student', 'Deactivated', 40),
        user(11, 'Kasun', 'Rajapaksha', 'kasun.r@a1academy.demo', 'Student', 'Active', 9),
        user(12, 'Nethmi', 'Senanayake', 'nethmi.s@a1academy.demo', 'Student', 'Active', 6),
        user(13, 'Chamath', 'Dias', 'chamath.d@a1academy.demo', 'Student', 'Active', 4),
        user(14, 'Hiruni', 'Abeysekera', 'hiruni.a@a1academy.demo', 'Student', 'Active', 2),
        user(15, 'Lahiru', 'Mendis', 'lahiru.m@a1academy.demo', 'Teacher', 'Rejected', 30),
    ];

    const categories = [
        { id: 1, name: 'Biology', description: 'Cells, genetics, ecosystems and the science of living things.' },
        { id: 2, name: 'Chemistry', description: 'Atoms, reactions and the chemistry behind everyday materials.' },
        { id: 3, name: 'Computer Science', description: 'Programming, algorithms and how software is built.' },
        { id: 4, name: 'English Literature', description: 'Reading, analysis and creative writing.' },
        { id: 5, name: 'Mathematics', description: 'Algebra, calculus, statistics and problem solving.' },
        { id: 6, name: 'Physics', description: 'Motion, energy, waves and the laws of the universe.' },
    ];

    const teacherSubjects = [
        { teacherId: 2, categoryId: 5 },
        { teacherId: 2, categoryId: 6 },
        { teacherId: 3, categoryId: 4 },
        { teacherId: 3, categoryId: 3 },
        { teacherId: 4, categoryId: 2 },
    ];

    const subjectRequests = [
        { id: 1, teacherId: 4, proposedName: 'Economics', status: 'Pending', createdAt: at(-3) },
        { id: 2, teacherId: 5, proposedName: 'Art History', status: 'Pending', createdAt: at(-1) },
    ];

    const classes = [
        { id: 1, name: 'Algebra Foundations', categoryId: 5, teacherId: 2, scheduledAt: at(3, 9), capacity: 30, status: 'Active' },
        { id: 2, name: 'Calculus Crash Course', categoryId: 5, teacherId: 2, scheduledAt: at(7, 14), capacity: 20, status: 'Active' },
        { id: 3, name: 'Mechanics 101', categoryId: 6, teacherId: 2, scheduledAt: at(5, 11), capacity: 2, status: 'Active' },
        { id: 4, name: 'Wave Physics', categoryId: 6, teacherId: 2, scheduledAt: at(12, 15), capacity: 25, status: 'Cancelled' },
        { id: 5, name: 'Creative Writing Workshop', categoryId: 4, teacherId: 3, scheduledAt: at(4, 16), capacity: 25, status: 'Active' },
        { id: 6, name: 'Intro to Python', categoryId: 3, teacherId: 3, scheduledAt: at(10, 13), capacity: 40, status: 'Active' },
    ];

    const enrollments = [
        [1, 6], [1, 7], [1, 8], [1, 11],
        [2, 6], [2, 9],
        [3, 7], [3, 8],
        [4, 6],
        [5, 7], [5, 12],
        [6, 6], [6, 8], [6, 9], [6, 13],
    ].map(([classId, studentId]) => ({ classId, studentId }));

    const attendance = [
        [1, 6, 'Present'], [1, 7, 'Present'], [1, 8, 'Absent'], [1, 11, 'Present'],
        [6, 6, 'Present'], [6, 8, 'Present'], [6, 9, 'Absent'],
        [2, 6, 'Present'],
    ].map(([classId, studentId, status]) => ({ classId, studentId, status }));

    const materials = [
        {
            id: 1, classId: 1, fileName: 'algebra-notes.txt', contentType: 'text/plain', uploadedAt: at(-4),
            text: 'Algebra Foundations - Lesson Notes\n\n1. Variables and expressions\n2. Solving linear equations\n3. Factorising quadratics\n',
        },
        {
            id: 2, classId: 1, fileName: 'practice-questions.txt', contentType: 'text/plain', uploadedAt: at(-2),
            text: 'Practice questions\n\n1) Solve 3x + 5 = 20\n2) Factorise x^2 + 5x + 6\n3) Simplify 2(a + 3) - 4a\n',
        },
        {
            id: 3, classId: 6, fileName: 'python-cheatsheet.txt', contentType: 'text/plain', uploadedAt: at(-3),
            text: 'Python cheat sheet\n\nprint("Hello")\nfor i in range(5):\n    print(i)\ndef add(a, b):\n    return a + b\n',
        },
    ].map((m) => ({ ...m, fileSizeBytes: m.text.length }));

    const assignments = [
        { id: 1, classId: 1, title: 'Linear Equations Worksheet', description: 'Solve all 20 equations on the worksheet and show your working.', dueAt: at(-2, 23) },
        { id: 2, classId: 1, title: 'Quadratics Problem Set', description: 'Complete problems 1-15 from chapter 4. Upload a PDF or photo of your answers.', dueAt: at(6, 23) },
        { id: 3, classId: 2, title: 'Limits Practice', description: 'Evaluate the limits in the attached sheet and explain two of them in words.', dueAt: at(9, 23) },
        { id: 4, classId: 6, title: 'Python Basics Exercise', description: 'Write a program that prints the first 20 Fibonacci numbers.', dueAt: at(-1, 23) },
        { id: 5, classId: 5, title: 'Short Story Draft', description: 'Write a 500-word short story on the theme "a journey".', dueAt: at(5, 23) },
    ];

    const submission = (id, assignmentId, studentId, daysAgo, status, grade, feedback, fileName) => {
        const text = `Submission by student ${studentId} for assignment ${assignmentId}.\n`;
        return {
            id, assignmentId, studentId, status, grade, feedback, fileName,
            contentType: 'text/plain', text, fileSizeBytes: text.length,
            submittedAt: at(-daysAgo, 18),
        };
    };

    const submissions = [
        submission(1, 1, 6, 3, 'Submitted', 92, 'Excellent work - clear and well set out.', 'linear-equations.txt'),
        submission(2, 1, 7, 1, 'Late', 78, 'Good, but submitted after the deadline.', 'worksheet-ravi.txt'),
        submission(3, 1, 8, 3, 'Submitted', null, null, 'amaya-worksheet.txt'),
        submission(4, 1, 11, 3, 'Submitted', 64, 'Check questions 12-15 again.', 'kasun-answers.txt'),
        submission(5, 4, 6, 2, 'Submitted', 85, 'Works well. Try adding comments.', 'fibonacci.py.txt'),
        submission(6, 4, 9, 2, 'Submitted', 55, 'Off-by-one error in the loop.', 'fib.txt'),
        submission(7, 4, 8, 0, 'Late', null, null, 'amaya-fib.txt'),
        submission(8, 2, 7, 1, 'Submitted', null, null, 'quadratics-ravi.txt'),
        submission(9, 3, 6, 1, 'Submitted', 88, 'Strong explanations.', 'limits-ishara.txt'),
        submission(10, 3, 9, 1, 'Submitted', 71, 'Good start - review one-sided limits.', 'limits-tharindu.txt'),
    ];

    const badgeTemplates = [
        { id: 1, name: 'Top Performer', iconName: 'emoji_events', criteria: 'Scored 90% or above on an assignment.' },
        { id: 2, name: 'Perfect Attendance', iconName: 'event_available', criteria: 'Attended every session of a class.' },
        { id: 3, name: 'Creative Thinker', iconName: 'lightbulb', criteria: 'Showed original thinking in class work.' },
        { id: 4, name: 'Team Player', iconName: 'groups', criteria: 'Helped classmates and worked well in groups.' },
    ].map((b) => ({ ...b, createdAt: at(-60), updatedAt: at(-60) }));

    const studentBadges = [
        { id: 1, studentId: 6, templateId: 1, teacherId: 2, comments: 'Outstanding result on the linear equations worksheet!', awardedAt: at(-2) },
        { id: 2, studentId: 7, templateId: 2, teacherId: 2, comments: 'Never missed a single Algebra session.', awardedAt: at(-5) },
        { id: 3, studentId: 8, templateId: 3, teacherId: 3, comments: 'A really inventive approach to the Python exercise.', awardedAt: at(-1) },
        { id: 4, studentId: 12, templateId: 4, teacherId: 3, comments: 'Always ready to help others in the workshop.', awardedAt: at(-8) },
    ];

    return {
        users, categories, teacherSubjects, subjectRequests, classes, enrollments, attendance,
        materials, assignments, submissions, badgeTemplates, studentBadges,
    };
}
