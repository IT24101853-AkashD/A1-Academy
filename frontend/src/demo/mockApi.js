// Demo mode: an in-browser stand-in for the API gateway, so the frontend runs fully on a static
// host (Vercel) with no backend. It replaces window.fetch for requests to VITE_API_URL and answers
// them from a small database kept in localStorage, using the same routes, rules and JSON shapes as
// the real ASP.NET services (see backend/*/Controllers). Only loaded when VITE_DEMO_MODE=true.

import { createSeed, DEMO_PASSWORD } from './seed';
import { buildXlsx, XLSX_CONTENT_TYPE } from './xlsx';

const STORAGE_KEY = 'a1-demo-db-v1';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const CLAIM_ID = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier';
const CLAIM_EMAIL = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress';
const CLAIM_ROLE = 'http://schemas.microsoft.com/ws/2008/06/identity/claims/role';

// ---------------------------------------------------------------- storage

let db = load();

function load() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) return JSON.parse(saved);
    } catch {
        // Corrupt or unavailable storage: fall back to fresh sample data.
    }
    return createSeed();
}

function save() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
        // Storage full (large uploads): keep working in memory for this visit.
    }
}

export function resetDemoData() {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    db = createSeed();
}

const nextId = (rows) => rows.reduce((max, r) => Math.max(max, r.id), 0) + 1;
const fullName = (u) => (u ? `${u.firstName} ${u.lastName ?? ''}`.trim() : '');
const findUser = (id) => db.users.find((u) => u.id === id);
const findCategory = (id) => db.categories.find((c) => c.id === id);
const findClass = (id) => db.classes.find((c) => c.id === id);
const nowIso = () => new Date().toISOString();

// ---------------------------------------------------------------- tokens

const b64url = (obj) => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function issueToken(u) {
    return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({
        [CLAIM_ID]: String(u.id),
        [CLAIM_EMAIL]: u.email,
        [CLAIM_ROLE]: u.role,
        email: u.email,
        demo: true,
    })}.demo`;
}

function currentUser(headers) {
    const auth = headers.get('authorization') || '';
    const token = auth.replace(/^Bearer\s+/i, '');
    try {
        const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const claims = JSON.parse(atob(payload + '='.repeat((4 - (payload.length % 4)) % 4)));
        const u = findUser(Number(claims[CLAIM_ID]));
        // Same live check as the real OnTokenValidated: a deactivated/removed account's token stops working.
        return u && u.status === 'Active' ? u : null;
    } catch {
        return null;
    }
}

// ---------------------------------------------------------------- responses

const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const text = (body, status) => new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });
const message = (msg, status) => json({ message: msg }, status);
const noContent = () => new Response(null, { status: 204 });
const file = (blob, contentType) => new Response(blob, { status: 200, headers: { 'Content-Type': contentType } });
const unauthorized = () => new Response(null, { status: 401 });
const forbidden = () => new Response(null, { status: 403 });

function storedFile(row) {
    if (row.dataUrl) {
        const [meta, data] = row.dataUrl.split(',');
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        return file(new Blob([bytes], { type: row.contentType }), meta.slice(5).split(';')[0] || row.contentType);
    }
    return file(new Blob([row.text ?? `${row.fileName} (demo file)\n`], { type: 'text/plain' }), 'text/plain');
}

async function readUpload(f) {
    const row = { fileName: f.name, contentType: f.type || 'application/octet-stream', fileSizeBytes: f.size };
    // Keep small files so they can be downloaded again; larger ones would overflow localStorage.
    if (f.size <= 300 * 1024) {
        row.dataUrl = await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.readAsDataURL(f);
        });
    } else {
        row.text = `${f.name} was uploaded in demo mode. Large files are not stored.\n`;
    }
    return row;
}

// ---------------------------------------------------------------- shapes

function userSummary(u) {
    return { id: u.id, name: fullName(u), email: u.email, role: u.role, status: u.status };
}

function profile(u) {
    return { name: fullName(u), firstName: u.firstName, lastName: u.lastName, email: u.email, role: u.role, phoneNumber: u.phoneNumber };
}

function teacherClass(c) {
    return {
        id: c.id, name: c.name, categoryId: c.categoryId, categoryName: findCategory(c.categoryId)?.name ?? '',
        scheduledAt: c.scheduledAt, capacity: c.capacity, enrolledCount: enrolledCount(c.id), status: c.status,
    };
}

function studentClass(c, studentId) {
    return {
        ...teacherClass(c),
        teacherId: c.teacherId,
        teacherName: fullName(findUser(c.teacherId)),
        isEnrolled: isEnrolled(c.id, studentId),
    };
}

const enrolledCount = (classId) => db.enrollments.filter((e) => e.classId === classId).length;
const isEnrolled = (classId, studentId) => db.enrollments.some((e) => e.classId === classId && e.studentId === studentId);
const round1 = (n) => Math.round(n * 10) / 10;
const average = (values) => (values.length ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null);

function roster(classId) {
    return db.enrollments
        .filter((e) => e.classId === classId)
        .map((e) => {
            const s = findUser(e.studentId);
            const mark = db.attendance.find((a) => a.classId === classId && a.studentId === e.studentId);
            return { id: s.id, firstName: s.firstName, lastName: s.lastName, email: s.email, attendanceStatus: mark?.status ?? null };
        });
}

function submissionDetail(s) {
    const student = findUser(s.studentId);
    return {
        id: s.id, studentId: s.studentId, studentName: fullName(student), studentEmail: student?.email ?? '',
        fileName: s.fileName, contentType: s.contentType, fileSizeBytes: s.fileSizeBytes,
        submittedAt: s.submittedAt, status: s.status, grade: s.grade, feedback: s.feedback,
    };
}

function submissionsSheet(classId, assignmentId) {
    const assignmentIds = db.assignments
        .filter((a) => a.classId === classId && (assignmentId == null || a.id === assignmentId))
        .map((a) => a.id);
    const rows = db.submissions
        .filter((s) => assignmentIds.includes(s.assignmentId))
        .map((s) => {
            const student = findUser(s.studentId);
            const title = db.assignments.find((a) => a.id === s.assignmentId)?.title ?? '';
            return [s.id, title, s.studentId, fullName(student), student?.email ?? '', s.fileName, s.submittedAt, s.status, s.grade ?? 'Ungraded', s.feedback ?? ''];
        });
    return file(
        buildXlsx('Submissions', ['Submission ID', 'Assignment', 'Student ID', 'Student Name', 'Student Email', 'File Name', 'Submitted At (UTC)', 'Status', 'Grade', 'Feedback'], rows),
        XLSX_CONTENT_TYPE,
    );
}

// ---------------------------------------------------------------- routes

const routes = [];
// role: null = public, '*' = any signed-in user, otherwise the required role.
const route = (method, pattern, role, handler) => {
    const keys = [];
    const regex = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)'))}$`);
    routes.push({ method, regex, keys, role, handler });
};

// ----- Auth

route('POST', '/api/auth/login', null, ({ body }) => {
    const u = db.users.find((x) => x.email.toLowerCase() === String(body.email ?? '').toLowerCase());
    if (!u || u.password !== body.password) return text('Invalid email or password.', 401);
    if (u.status === 'Pending') return text('Your account is pending administrator approval.', 401);
    if (u.status === 'Rejected') return text('Your registration was not approved. Please contact support.', 401);
    if (u.status === 'Deactivated') return text('Your account has been deactivated. Please contact support.', 401);
    return json({ token: issueToken(u), role: u.role });
});

route('POST', '/api/auth/google-login', null, () => {
    // No Google round-trip in demo mode: sign in as the demo student.
    const u = db.users.find((x) => x.email === 'student@a1academy.demo');
    return json({ token: issueToken(u), role: u.role });
});

route('POST', '/api/auth/send-otp', null, ({ body }) => {
    if (!body.skipEmailCheck && db.users.some((u) => u.email.toLowerCase() === String(body.email).toLowerCase())) {
        return text('This email is already taken.', 400);
    }
    return json({ message: 'OTP sent successfully.' });
});

// Demo mode sends no email: any 5-digit code is accepted.
const validOtp = (otp) => /^\d{5}$/.test(String(otp ?? ''));

route('POST', '/api/auth/verify-otp', null, ({ body }) =>
    validOtp(body.otp) ? json({ message: 'Email successfully verified.' }) : text('Invalid or expired OTP.', 400));

route('POST', '/api/auth/register', null, async ({ form }) => {
    const get = (name) => {
        for (const [k, v] of form.entries()) if (k.toLowerCase() === name.toLowerCase()) return v;
        return null;
    };
    const role = get('role') || 'Student';
    const email = String(get('email') ?? '').trim();
    if (!['Student', 'Teacher'].includes(role)) return text('Invalid role. Registration is only available for Student or Teacher accounts.', 400);
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return text('Email already exists.', 400);

    const categoryIds = [...form.entries()].filter(([k]) => k.toLowerCase() === 'categoryids').map(([, v]) => Number(v));
    const otherSubject = String(get('otherSubject') ?? '').trim();
    if (role === 'Teacher' && categoryIds.length === 0 && !otherSubject) {
        return text('Please select the subject you teach, or type it in under "Other".', 400);
    }

    const u = {
        id: nextId(db.users), firstName: get('firstName') || 'New', lastName: get('lastName') || null, email,
        password: get('password'), role, status: role === 'Teacher' ? 'Pending' : 'Active',
        phoneNumber: null, authProvider: 'Local', createdAt: nowIso(),
    };
    db.users.push(u);
    if (role === 'Teacher') {
        categoryIds.filter((id) => findCategory(id)).forEach((categoryId) => db.teacherSubjects.push({ teacherId: u.id, categoryId }));
        if (otherSubject) {
            db.subjectRequests.push({ id: nextId(db.subjectRequests), teacherId: u.id, proposedName: otherSubject, status: 'Pending', createdAt: nowIso() });
        }
    }
    save();
    return json({ message: 'User registered successfully.', isApproved: u.status === 'Active' });
});

route('POST', '/api/auth/forgot-password', null, ({ body }) => {
    const u = db.users.find((x) => x.email.toLowerCase() === String(body.email).toLowerCase() && x.firstName === body.firstName);
    return u ? json({ message: 'Reset code sent successfully.' }) : text("We couldn't find an account matching that Name and Email.", 400);
});

route('POST', '/api/auth/verify-reset-otp', null, ({ body }) =>
    validOtp(body.otp) ? json({ token: `demo-reset-${body.email}` }) : text('Invalid or expired reset code.', 400));

route('POST', '/api/auth/reset-password', null, ({ body }) => {
    const u = db.users.find((x) => x.email.toLowerCase() === String(body.email).toLowerCase());
    if (!u || body.token !== `demo-reset-${body.email}`) return text('Invalid or expired reset token.', 400);
    u.password = body.newPassword;
    save();
    return json({ message: 'Password reset successfully.' });
});

route('GET', '/api/auth/me', '*', ({ me }) => json(profile(me)));

route('PUT', '/api/auth/me', '*', ({ me, body }) => {
    const firstName = String(body.firstName ?? '').trim();
    const lastName = String(body.lastName ?? '').trim();
    const phone = String(body.phoneNumber ?? '').trim();
    if (!firstName) return text('First name is required.', 400);
    if (firstName.length > 50) return text('First name must be 50 characters or fewer.', 400);
    if (lastName.length > 50) return text('Last name must be 50 characters or fewer.', 400);
    if (phone && !/^[0-9+()\-\s]{7,20}$/.test(phone)) return text('Enter a valid phone number.', 400);
    me.firstName = firstName;
    me.lastName = lastName || null;
    me.phoneNumber = phone || null;
    save();
    return json(profile(me));
});

route('PUT', '/api/auth/me/credentials', '*', ({ me, body }) => {
    if (me.email !== body.currentEmail) return text('Invalid current email provided.', 400);
    if (body.newEmail) {
        if (db.users.some((u) => u.id !== me.id && u.email.toLowerCase() === body.newEmail.toLowerCase())) return text('That email is already in use.', 400);
        me.email = body.newEmail;
    }
    if (body.newPassword) me.password = body.newPassword;
    save();
    return json({ message: 'Credentials updated successfully.' });
});

// ----- Admin: users

function filteredUsers(query) {
    const role = query.get('role');
    const status = (query.get('status') || '').toLowerCase();
    return db.users
        .filter((u) => !role || u.role === role)
        .filter((u) => !['pending', 'active', 'rejected', 'deactivated'].includes(status) || u.status.toLowerCase() === status)
        .sort((a, b) => fullName(a).localeCompare(fullName(b)));
}

route('GET', '/api/users', 'Admin', ({ query }) => {
    const page = Math.max(Number(query.get('page')) || 1, 1);
    const pageSize = Math.min(Math.max(Number(query.get('pageSize')) || 10, 1), 100);
    const all = filteredUsers(query);
    return json({
        items: all.slice((page - 1) * pageSize, page * pageSize).map(userSummary),
        page, pageSize, totalCount: all.length,
        totalPages: all.length === 0 ? 0 : Math.ceil(all.length / pageSize),
    });
});

route('GET', '/api/users/export', 'Admin', ({ query }) =>
    file(buildXlsx('Users', ['User ID', 'Name', 'Email', 'Role', 'Account Status'],
        filteredUsers(query).map((u) => [u.id, fullName(u), u.email, u.role, u.status])), XLSX_CONTENT_TYPE));

route('GET', '/api/users/stats', 'Admin', () => {
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const members = db.users.filter((u) => u.role === 'Student' || u.role === 'Teacher');
    const teachers = db.users.filter((u) => u.role === 'Teacher');
    const recent = (u) => Date.parse(u.createdAt) >= since;
    return json({
        totalUsers: members.length,
        newUsersLast30Days: members.filter(recent).length,
        activeTeachers: teachers.filter((u) => u.status === 'Active').length,
        newTeachersLast30Days: teachers.filter((u) => u.status === 'Active' && recent(u)).length,
        pendingApprovals: teachers.filter((u) => u.status === 'Pending').length,
        totalCategories: db.categories.length,
    });
});

route('GET', '/api/users/growth-report', 'Admin', ({ query }) => {
    const start = new Date(`${query.get('startDate')}T00:00:00Z`);
    const endExclusive = new Date(`${query.get('endDate')}T00:00:00Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    if (endExclusive <= start) return message('The end date must be on or after the start date.', 400);
    const inRange = db.users.filter((u) => {
        const t = Date.parse(u.createdAt);
        return t >= start.getTime() && t < endExclusive.getTime();
    });
    const byDay = {};
    inRange.filter((u) => u.role !== 'Admin').forEach((u) => {
        const day = `${u.createdAt.slice(0, 10)}T00:00:00`;
        byDay[day] = (byDay[day] || 0) + 1;
    });
    return json({
        startDate: start.toISOString(),
        endDate: new Date(endExclusive.getTime() - 1).toISOString(),
        totalStudents: inRange.filter((u) => u.role === 'Student').length,
        totalTeachers: inRange.filter((u) => u.role === 'Teacher').length,
        timeline: Object.keys(byDay).sort().map((date) => ({ date, count: byDay[date] })),
    });
});

const TRANSITIONS = {
    approve: { from: 'Pending', to: 'Active', error: 'Only a pending account can be approved.' },
    reject: { from: 'Pending', to: 'Rejected', error: 'Only a pending account can be rejected.' },
    deactivate: { from: 'Active', to: 'Deactivated', error: 'Only an active account can be deactivated.' },
    reactivate: { from: 'Deactivated', to: 'Active', error: 'Only a deactivated account can be reactivated.' },
};

route('PATCH', '/api/users/:id/:action', 'Admin', ({ me, params }) => {
    const rule = TRANSITIONS[params.action];
    if (!rule) return new Response(null, { status: 404 });
    const id = Number(params.id);
    if (id === me.id) return message('You cannot change your own account status. Ask another administrator to do this for you.', 400);
    const u = findUser(id);
    if (!u) return message('User not found.', 404);
    if (u.status !== rule.from) return message(rule.error, 400);
    u.status = rule.to;
    save();
    return json(userSummary(u));
});

route('DELETE', '/api/users/:id', 'Admin', ({ params }) => {
    const id = Number(params.id);
    const u = findUser(id);
    if (!u) return message('User not found.', 404);
    if (u.role !== 'Student' && u.role !== 'Teacher') return message('Only Student and Teacher accounts can be deleted.', 400);
    if (u.role === 'Teacher') {
        const count = db.classes.filter((c) => c.teacherId === id).length;
        if (count > 0) return message(`This teacher has ${count} class${count === 1 ? '' : 'es'}, so the account can't be deleted. Deactivate it instead.`, 409);
    }
    db.users = db.users.filter((x) => x.id !== id);
    db.enrollments = db.enrollments.filter((e) => e.studentId !== id);
    db.teacherSubjects = db.teacherSubjects.filter((t) => t.teacherId !== id);
    db.subjectRequests = db.subjectRequests.filter((r) => r.teacherId !== id);
    save();
    return noContent();
});

// ----- Categories

const categoryList = () => [...db.categories].sort((a, b) => a.name.localeCompare(b.name));

function validateCategory(body, ignoreId) {
    const name = String(body.name ?? '').trim();
    const description = String(body.description ?? '').trim();
    if (!name) return { error: 'Category name is required.' };
    if (name.length > 100) return { error: 'Category name must be 100 characters or fewer.' };
    if (!description) return { error: 'Category description is required.' };
    if (description.length > 500) return { error: 'Category description must be 500 characters or fewer.' };
    if (db.categories.some((c) => c.id !== ignoreId && c.name.toLowerCase() === name.toLowerCase())) {
        return { error: 'A category with this name already exists.' };
    }
    return { name, description };
}

route('GET', '/api/categories/public', null, () => json(categoryList()));
route('GET', '/api/categories', '*', () => json(categoryList()));

route('GET', '/api/categories/:id', '*', ({ params }) => {
    const c = findCategory(Number(params.id));
    return c ? json(c) : message('Category not found.', 404);
});

route('POST', '/api/categories', 'Admin', ({ body }) => {
    const v = validateCategory(body, null);
    if (v.error) return message(v.error, 400);
    const c = { id: nextId(db.categories), name: v.name, description: v.description };
    db.categories.push(c);
    save();
    return json(c, 201);
});

route('PUT', '/api/categories/:id', 'Admin', ({ params, body }) => {
    const c = findCategory(Number(params.id));
    if (!c) return message('Category not found.', 404);
    const v = validateCategory(body, c.id);
    if (v.error) return message(v.error, 400);
    c.name = v.name;
    c.description = v.description;
    save();
    return json(c);
});

route('DELETE', '/api/categories/:id', 'Admin', ({ params }) => {
    const id = Number(params.id);
    if (!findCategory(id)) return message('Category not found.', 404);
    if (db.classes.some((c) => c.categoryId === id && c.status === 'Active')) {
        return message('This category cannot be deleted until all associated classes are reassigned or canceled.', 409);
    }
    if (db.teacherSubjects.some((t) => t.categoryId === id)) {
        return message('This category cannot be deleted while a teacher has selected it as a subject they teach.', 409);
    }
    db.categories = db.categories.filter((c) => c.id !== id);
    save();
    return noContent();
});

// ----- Admin: subject requests

route('GET', '/api/teacher-subject-requests', 'Admin', ({ query }) => {
    const status = (query.get('status') || 'Pending').toLowerCase();
    if (!['pending', 'approved', 'rejected'].includes(status)) return message('status must be Pending, Approved, or Rejected.', 400);
    return json(db.subjectRequests
        .filter((r) => r.status.toLowerCase() === status)
        .map((r) => {
            const t = findUser(r.teacherId);
            return { id: r.id, teacherId: r.teacherId, teacherName: fullName(t), teacherEmail: t?.email ?? '', proposedName: r.proposedName, status: r.status, createdAt: r.createdAt };
        }));
});

route('POST', '/api/teacher-subject-requests/:id/approve', 'Admin', ({ params, body }) => {
    const r = db.subjectRequests.find((x) => x.id === Number(params.id));
    if (!r) return message('Request not found.', 404);
    if (r.status !== 'Pending') return message('This request has already been reviewed.', 409);
    const categoryId = Number(body.categoryId);
    if (!findCategory(categoryId)) return message("Select a category that exists - add it first if it doesn't yet.", 400);
    if (db.teacherSubjects.some((t) => t.teacherId === r.teacherId && t.categoryId === categoryId)) return message('This teacher already has that subject.', 409);
    db.teacherSubjects.push({ teacherId: r.teacherId, categoryId });
    r.status = 'Approved';
    save();
    return json({ message: 'Approved. The teacher is now assigned to this subject.' });
});

route('POST', '/api/teacher-subject-requests/:id/reject', 'Admin', ({ params }) => {
    const r = db.subjectRequests.find((x) => x.id === Number(params.id));
    if (!r) return message('Request not found.', 404);
    if (r.status !== 'Pending') return message('This request has already been reviewed.', 409);
    r.status = 'Rejected';
    save();
    return json({ message: 'Request rejected.' });
});

// ----- Admin: badge templates

const badgeDto = (b) => ({ id: b.id, name: b.name, iconName: b.iconName, criteria: b.criteria, createdAt: b.createdAt, updatedAt: b.updatedAt });

route('GET', '/api/admin/badges', 'Admin', () => json(db.badgeTemplates.map(badgeDto)));

route('GET', '/api/admin/badges/:id', 'Admin', ({ params }) => {
    const b = db.badgeTemplates.find((x) => x.id === Number(params.id));
    return b ? json(badgeDto(b)) : message('Badge template not found.', 404);
});

route('POST', '/api/admin/badges', 'Admin', ({ body }) => {
    const b = { id: nextId(db.badgeTemplates), name: body.name, iconName: body.iconName, criteria: body.criteria, createdAt: nowIso(), updatedAt: nowIso() };
    db.badgeTemplates.push(b);
    save();
    return json(badgeDto(b), 201);
});

route('PUT', '/api/admin/badges/:id', 'Admin', ({ params, body }) => {
    const b = db.badgeTemplates.find((x) => x.id === Number(params.id));
    if (!b) return message('Badge template not found.', 404);
    Object.assign(b, { name: body.name, iconName: body.iconName, criteria: body.criteria, updatedAt: nowIso() });
    save();
    return noContent();
});

route('DELETE', '/api/admin/badges/:id', 'Admin', ({ params }) => {
    const id = Number(params.id);
    if (!db.badgeTemplates.some((x) => x.id === id)) return message('Badge template not found.', 404);
    db.badgeTemplates = db.badgeTemplates.filter((x) => x.id !== id);
    db.studentBadges = db.studentBadges.filter((x) => x.templateId !== id);
    save();
    return noContent();
});

// ----- Teacher

const ownClass = (me, id) => {
    const c = findClass(Number(id));
    return c && c.teacherId === me.id ? c : null;
};

route('GET', '/api/teacher/subjects', 'Teacher', ({ me }) =>
    json(db.teacherSubjects
        .filter((t) => t.teacherId === me.id)
        .map((t) => findCategory(t.categoryId))
        .filter(Boolean)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => ({ categoryId: c.id, name: c.name, description: c.description }))));

route('POST', '/api/teacher/subjects', 'Teacher', ({ me, body }) => {
    if (db.teacherSubjects.some((t) => t.teacherId === me.id)) {
        return message("You've already registered the subject(s) you teach, and that can't be changed. Contact an administrator if this needs to be corrected.", 409);
    }
    const ids = [...new Set(body.categoryIds ?? [])];
    if (ids.length === 0) return message('Select at least one subject to register.', 400);
    if (ids.some((id) => !findCategory(id))) return message("One or more selected subjects don't exist.", 400);
    ids.forEach((categoryId) => db.teacherSubjects.push({ teacherId: me.id, categoryId }));
    save();
    return json(ids.map(findCategory).map((c) => ({ categoryId: c.id, name: c.name, description: c.description })));
});

route('GET', '/api/teacher/classes', 'Teacher', ({ me }) =>
    json(db.classes.filter((c) => c.teacherId === me.id).sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt)).map(teacherClass)));

route('POST', '/api/teacher/classes', 'Teacher', ({ me, body }) => {
    const name = String(body.name ?? '').trim();
    const categoryId = Number(body.categoryId);
    const capacity = Number(body.capacity);
    if (!name) return message('Class name is required.', 400);
    if (name.length > 100) return message('Class name must be 100 characters or fewer.', 400);
    if (!findCategory(categoryId)) return message('Select a valid subject category.', 400);
    if (!db.teacherSubjects.some((t) => t.teacherId === me.id && t.categoryId === categoryId)) {
        return message("You can only schedule classes for a subject you're registered to teach.", 400);
    }
    const scheduled = new Date(body.scheduledAt);
    if (Number.isNaN(scheduled.getTime()) || scheduled <= new Date()) return message('Class date and time must be in the future.', 400);
    if (!(capacity >= 1)) return message('Capacity must be at least 1 student.', 400);
    const c = { id: nextId(db.classes), name, categoryId, teacherId: me.id, scheduledAt: scheduled.toISOString(), capacity, status: 'Active' };
    db.classes.push(c);
    save();
    return json(teacherClass(c), 201);
});

route('POST', '/api/teacher/classes/:id/cancel', 'Teacher', ({ me, params }) => {
    const c = ownClass(me, params.id);
    if (!c) return message('Class not found.', 404);
    if (c.status === 'Cancelled') return message('This class has already been cancelled.', 409);
    c.status = 'Cancelled';
    save();
    return json(teacherClass(c));
});

route('GET', '/api/teacher/classes/:id/roster', 'Teacher', ({ me, params }) =>
    ownClass(me, params.id) ? json(roster(Number(params.id))) : message('Class not found.', 404));

route('GET', '/api/teacher/classes/:id/roster/export', 'Teacher', ({ me, params }) => {
    if (!ownClass(me, params.id)) return message('Class not found.', 404);
    return file(buildXlsx('Roster', ['Student ID', 'First Name', 'Last Name', 'Email', 'Attendance Status'],
        roster(Number(params.id)).map((s) => [s.id, s.firstName, s.lastName ?? '', s.email, s.attendanceStatus ?? 'Unmarked'])), XLSX_CONTENT_TYPE);
});

route('POST', '/api/teacher/classes/:id/attendance', 'Teacher', ({ me, params, body }) => {
    const c = ownClass(me, params.id);
    if (!c) return message('Class not found.', 404);
    if (c.status === 'Cancelled') return message("Attendance can't be marked for a cancelled class.", 409);
    const entries = body.entries ?? [];
    if (entries.length === 0) return message("Include at least one student's attendance.", 400);
    if (entries.some((e) => !['Present', 'Absent'].includes(e.status))) return message('Attendance status must be Present or Absent.', 400);
    if (entries.some((e) => !isEnrolled(c.id, e.studentId))) return message('One or more students are not enrolled in this class.', 400);
    entries.forEach((e) => {
        const mark = db.attendance.find((a) => a.classId === c.id && a.studentId === e.studentId);
        if (mark) mark.status = e.status;
        else db.attendance.push({ classId: c.id, studentId: e.studentId, status: e.status });
    });
    save();
    return json(roster(c.id));
});

route('GET', '/api/teacher/classes/:id/grade-distribution', 'Teacher', ({ me, params }) => {
    const c = ownClass(me, params.id);
    if (!c) return message('Class not found.', 404);
    if (c.status === 'Cancelled') return message('Grade distribution reports are only available for active or completed classes.', 400);
    const assignments = db.assignments.filter((a) => a.classId === c.id).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const subs = db.submissions.filter((s) => assignments.some((a) => a.id === s.assignmentId));
    const grades = subs.filter((s) => s.grade != null).map((s) => s.grade);
    const bucket = (label, range, test) => {
        const count = grades.filter(test).length;
        return { label, gradeRange: range, count, percentage: grades.length ? round1((count / grades.length) * 100) : 0 };
    };
    return json({
        classId: c.id, className: c.name, categoryName: findCategory(c.categoryId)?.name ?? '',
        enrolledCount: enrolledCount(c.id), status: c.status, scheduledAt: c.scheduledAt,
        totalAssignments: assignments.length, totalSubmissions: subs.length, gradedSubmissionsCount: grades.length,
        averageGrade: average(grades) ?? 0,
        distribution: [
            bucket('A (90-100%)', '90-100', (g) => g >= 90),
            bucket('B (80-89%)', '80-89', (g) => g >= 80 && g < 90),
            bucket('C (70-79%)', '70-79', (g) => g >= 70 && g < 80),
            bucket('D (60-69%)', '60-69', (g) => g >= 60 && g < 70),
            bucket('F (0-59%)', '0-59', (g) => g < 60),
        ],
        assignments: assignments.map((a) => {
            const forA = subs.filter((s) => s.assignmentId === a.id);
            const g = forA.filter((s) => s.grade != null).map((s) => s.grade);
            return {
                assignmentId: a.id, title: a.title, dueAt: a.dueAt, submissionsCount: forA.length, gradedCount: g.length,
                averageGrade: average(g), minGrade: g.length ? Math.min(...g) : null, maxGrade: g.length ? Math.max(...g) : null,
            };
        }),
    });
});

route('GET', '/api/teacher/classes/:id/submissions/export', 'Teacher', ({ me, params, query }) => {
    if (!ownClass(me, params.id)) return message('Class not found.', 404);
    const assignmentId = query.get('assignmentId');
    return submissionsSheet(Number(params.id), assignmentId ? Number(assignmentId) : null);
});

const materialSummary = (m) => ({ id: m.id, fileName: m.fileName, contentType: m.contentType, fileSizeBytes: m.fileSizeBytes, uploadedAt: m.uploadedAt });
const classMaterials = (classId) =>
    db.materials.filter((m) => m.classId === classId).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).map(materialSummary);

route('GET', '/api/teacher/classes/:id/materials', 'Teacher', ({ me, params }) =>
    ownClass(me, params.id) ? json(classMaterials(Number(params.id))) : message('Class not found.', 404));

route('POST', '/api/teacher/classes/:id/materials', 'Teacher', async ({ me, params, form }) => {
    const c = ownClass(me, params.id);
    if (!c) return message('Class not found.', 404);
    if (c.status === 'Cancelled') return message("Materials can't be added to a cancelled class.", 409);
    const f = form?.get('file');
    if (!f || !f.size) return message('Select a file to upload.', 400);
    if (f.size > 10 * 1024 * 1024) return message('File must be 10MB or smaller.', 400);
    const m = { id: nextId(db.materials), classId: c.id, uploadedAt: nowIso(), ...(await readUpload(f)) };
    db.materials.push(m);
    save();
    return json(materialSummary(m));
});

route('DELETE', '/api/teacher/classes/:id/materials/:materialId', 'Teacher', ({ me, params }) => {
    if (!ownClass(me, params.id)) return message('Class not found.', 404);
    const id = Number(params.materialId);
    if (!db.materials.some((m) => m.id === id && m.classId === Number(params.id))) return message('Material not found.', 404);
    db.materials = db.materials.filter((m) => m.id !== id);
    save();
    return noContent();
});

route('GET', '/api/teacher/classes/:id/assignments', 'Teacher', ({ me, params }) => {
    if (!ownClass(me, params.id)) return message('Class not found.', 404);
    return json(db.assignments
        .filter((a) => a.classId === Number(params.id))
        .sort((a, b) => b.dueAt.localeCompare(a.dueAt))
        .map((a) => ({ id: a.id, title: a.title, description: a.description, dueAt: a.dueAt, submissionCount: db.submissions.filter((s) => s.assignmentId === a.id).length })));
});

route('POST', '/api/teacher/classes/:id/assignments', 'Teacher', ({ me, params, body }) => {
    const c = ownClass(me, params.id);
    if (!c) return message('Class not found.', 404);
    if (c.status === 'Cancelled') return message("Assignments can't be added to a cancelled class.", 409);
    const title = String(body.title ?? '').trim();
    const description = String(body.description ?? '').trim();
    if (!title) return message('Assignment title is required.', 400);
    if (title.length > 150) return message('Assignment title must be 150 characters or fewer.', 400);
    if (!description) return message('Assignment description is required.', 400);
    const due = new Date(body.dueAt);
    if (Number.isNaN(due.getTime()) || due <= new Date()) return message('Due date and time cannot be in the past.', 400);
    const a = { id: nextId(db.assignments), classId: c.id, title, description, dueAt: due.toISOString() };
    db.assignments.push(a);
    save();
    return json({ ...a, submissionCount: 0 });
});

const ownAssignment = (me, classId, assignmentId) =>
    ownClass(me, classId) && db.assignments.find((a) => a.id === Number(assignmentId) && a.classId === Number(classId));

route('GET', '/api/teacher/classes/:id/assignments/:aid/submissions', 'Teacher', ({ me, params }) => {
    if (!ownClass(me, params.id)) return message('Class not found.', 404);
    if (!ownAssignment(me, params.id, params.aid)) return message('Assignment not found.', 404);
    return json(db.submissions
        .filter((s) => s.assignmentId === Number(params.aid))
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
        .map(submissionDetail));
});

route('GET', '/api/teacher/classes/:id/assignments/:aid/submissions/export', 'Teacher', ({ me, params }) => {
    if (!ownClass(me, params.id)) return message('Class not found.', 404);
    if (!ownAssignment(me, params.id, params.aid)) return message('Assignment not found.', 404);
    return submissionsSheet(Number(params.id), Number(params.aid));
});

route('GET', '/api/teacher/classes/:id/assignments/:aid/submissions/:sid/download', 'Teacher', ({ me, params }) => {
    if (!ownAssignment(me, params.id, params.aid)) return message('Class not found.', 404);
    const s = db.submissions.find((x) => x.id === Number(params.sid) && x.assignmentId === Number(params.aid));
    return s ? storedFile(s) : message('Submission not found.', 404);
});

route('PATCH', '/api/teacher/classes/:id/assignments/:aid/submissions/:sid/grade', 'Teacher', ({ me, params, body }) => {
    if (!ownAssignment(me, params.id, params.aid)) return message('Class not found.', 404);
    const s = db.submissions.find((x) => x.id === Number(params.sid) && x.assignmentId === Number(params.aid));
    if (!s) return message('Submission not found.', 404);
    s.grade = body.grade == null || body.grade === '' ? null : Number(body.grade);
    s.feedback = body.feedback ?? null;
    save();
    return json({ message: 'Grade updated successfully.' });
});

route('GET', '/api/teacher/badges/templates', 'Teacher', () =>
    json([...db.badgeTemplates].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ id: t.id, name: t.name, criteria: t.criteria, iconName: t.iconName }))));

route('POST', '/api/teacher/badges/award', 'Teacher', ({ me, body }) => {
    const studentId = Number(body.studentId);
    const templateId = Number(body.masterBadgeTemplateId);
    if (!studentId || !templateId) return message('StudentId and MasterBadgeTemplateId are required.', 400);
    if (!db.badgeTemplates.some((t) => t.id === templateId)) return message('Badge template not found.', 404);
    const student = findUser(studentId);
    if (!student || student.role !== 'Student') return message('Student not found.', 404);
    if (!db.enrollments.some((e) => e.studentId === studentId && findClass(e.classId)?.teacherId === me.id)) {
        return message('You can only award badges to students enrolled in your classes.', 400);
    }
    db.studentBadges.push({ id: nextId(db.studentBadges), studentId, templateId, teacherId: me.id, comments: body.comments ?? null, awardedAt: nowIso() });
    save();
    return json({ message: 'Badge awarded successfully.' });
});

// ----- Student

route('GET', '/api/student/classes', 'Student', ({ me, query }) => {
    const categoryId = query.get('categoryId');
    const teacherName = (query.get('teacherName') || '').trim().toLowerCase();
    return json(db.classes
        .filter((c) => c.status === 'Active')
        .filter((c) => !categoryId || c.categoryId === Number(categoryId))
        .filter((c) => !teacherName || fullName(findUser(c.teacherId)).toLowerCase().includes(teacherName))
        .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
        .map((c) => studentClass(c, me.id)));
});

const myClasses = (me) =>
    db.enrollments
        .filter((e) => e.studentId === me.id)
        .map((e) => findClass(e.classId))
        .filter(Boolean)
        .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt));

route('GET', '/api/student/classes/mine', 'Student', ({ me }) => json(myClasses(me).map((c) => studentClass(c, me.id))));

function classProgress(me, c) {
    const marks = db.attendance.filter((a) => a.classId === c.id && a.studentId === me.id);
    const present = marks.filter((a) => a.status === 'Present').length;
    const asgIds = db.assignments.filter((a) => a.classId === c.id).map((a) => a.id);
    const graded = db.submissions.filter((s) => s.studentId === me.id && asgIds.includes(s.assignmentId) && s.grade != null).map((s) => s.grade);
    return { marks, present, graded };
}

route('GET', '/api/student/classes/export', 'Student', ({ me }) =>
    file(buildXlsx('My Classes',
        ['Class ID', 'Class Name', 'Subject', 'Teacher', 'Scheduled At (UTC)', 'Class Status', 'Attendance Status', 'Graded Submissions', 'Average Grade (%)'],
        myClasses(me).map((c) => {
            const p = classProgress(me, c);
            return [c.id, c.name, findCategory(c.categoryId)?.name ?? '', fullName(findUser(c.teacherId)), c.scheduledAt, c.status,
                p.marks[0]?.status ?? 'Unmarked', p.graded.length, average(p.graded) ?? 'Not graded'];
        })), XLSX_CONTENT_TYPE));

route('GET', '/api/student/classes/my-progress', 'Student', ({ me }) => {
    const classes = myClasses(me);
    const marks = db.attendance.filter((a) => a.studentId === me.id);
    const present = marks.filter((a) => a.status === 'Present').length;
    const asgIds = db.assignments.filter((a) => classes.some((c) => c.id === a.classId)).map((a) => a.id);
    const subs = db.submissions.filter((s) => s.studentId === me.id && asgIds.includes(s.assignmentId));
    const grades = subs.filter((s) => s.grade != null).map((s) => s.grade);
    return json({
        studentId: me.id, studentName: fullName(me), enrolledClassesCount: classes.length,
        totalAttendanceRecords: marks.length, presentAttendanceRecords: present,
        overallAttendancePercentage: marks.length ? round1((present / marks.length) * 100) : 0,
        totalSubmissionsCount: subs.length, gradedSubmissionsCount: grades.length, overallAverageGrade: average(grades) ?? 0,
        classDetails: classes.map((c) => {
            const p = classProgress(me, c);
            return {
                classId: c.id, className: c.name, categoryName: findCategory(c.categoryId)?.name ?? '', teacherName: fullName(findUser(c.teacherId)),
                totalAttendance: p.marks.length, presentAttendance: p.present,
                attendancePercentage: p.marks.length ? round1((p.present / p.marks.length) * 100) : null,
                gradedSubmissions: p.graded.length, averageGrade: average(p.graded),
            };
        }),
    });
});

route('GET', '/api/student/classes/:id', 'Student', ({ me, params }) => {
    const c = findClass(Number(params.id));
    return c ? json(studentClass(c, me.id)) : message('Class not found.', 404);
});

route('POST', '/api/student/classes/:id/enroll', 'Student', ({ me, params }) => {
    const c = findClass(Number(params.id));
    if (!c) return message('Class not found.', 404);
    if (c.status !== 'Active') return message('This class has been cancelled.', 409);
    if (isEnrolled(c.id, me.id)) return message('You are already enrolled in this class.', 409);
    if (enrolledCount(c.id) >= c.capacity) return message('This class is full.', 409);
    db.enrollments.push({ classId: c.id, studentId: me.id });
    save();
    return json(studentClass(c, me.id));
});

function enrolledClass(me, id) {
    const c = findClass(Number(id));
    if (!c) return { error: message('Class not found.', 404) };
    if (!isEnrolled(c.id, me.id)) return { error: forbidden() };
    return { c };
}

route('GET', '/api/student/classes/:id/materials', 'Student', ({ me, params }) => {
    const { c, error } = enrolledClass(me, params.id);
    return error ?? json(classMaterials(c.id));
});

route('GET', '/api/student/classes/:id/materials/:mid/download', 'Student', ({ me, params }) => {
    const { c, error } = enrolledClass(me, params.id);
    if (error) return error;
    const m = db.materials.find((x) => x.id === Number(params.mid) && x.classId === c.id);
    return m ? storedFile(m) : message('Material not found.', 404);
});

route('GET', '/api/student/classes/:id/assignments', 'Student', ({ me, params }) => {
    const { c, error } = enrolledClass(me, params.id);
    if (error) return error;
    return json(db.assignments
        .filter((a) => a.classId === c.id)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
        .map((a) => {
            const s = db.submissions.find((x) => x.assignmentId === a.id && x.studentId === me.id);
            return { id: a.id, title: a.title, description: a.description, dueAt: a.dueAt, mySubmissionStatus: s?.status ?? null, grade: s?.grade ?? null, feedback: s?.feedback ?? null };
        }));
});

route('POST', '/api/student/classes/:id/assignments/:aid/submissions', 'Student', async ({ me, params, form }) => {
    const { c, error } = enrolledClass(me, params.id);
    if (error) return error;
    if (c.status === 'Cancelled') return message('This class has been cancelled, so submissions are closed.', 409);
    const a = db.assignments.find((x) => x.id === Number(params.aid) && x.classId === c.id);
    if (!a) return message('Assignment not found.', 404);
    if (db.submissions.some((s) => s.assignmentId === a.id && s.studentId === me.id)) return message("You've already submitted this assignment.", 409);
    const f = form?.get('file');
    if (!f || !f.size) return message('Select a file to submit.', 400);
    if (f.size > 10 * 1024 * 1024) return message('File must be 10MB or smaller.', 400);
    const status = new Date() > new Date(a.dueAt) ? 'Late' : 'Submitted';
    db.submissions.push({ id: nextId(db.submissions), assignmentId: a.id, studentId: me.id, submittedAt: nowIso(), status, grade: null, feedback: null, ...(await readUpload(f)) });
    save();
    return json({ id: a.id, title: a.title, description: a.description, dueAt: a.dueAt, mySubmissionStatus: status, grade: null, feedback: null });
});

// ----- Public

route('GET', '/api/recognition/board', null, () =>
    json([...db.studentBadges]
        .sort((a, b) => b.awardedAt.localeCompare(a.awardedAt))
        .slice(0, 50)
        .map((sb) => {
            const t = db.badgeTemplates.find((x) => x.id === sb.templateId);
            const teacher = findUser(sb.teacherId);
            return {
                id: sb.id, studentName: fullName(findUser(sb.studentId)) || 'Former student',
                badgeName: t?.name ?? 'Badge', badgeIcon: t?.iconName ?? 'military_tech',
                teacherName: teacher ? fullName(teacher) : 'System', comments: sb.comments, awardedAt: sb.awardedAt,
            };
        })));

// ---------------------------------------------------------------- dispatcher

async function handle(url, init) {
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers || {});
    const path = url.pathname.replace(/\/+$/, '');

    const candidates = routes.filter((r) => r.regex.test(path));
    if (candidates.length === 0) return message('Not found in demo mode.', 404);
    const match = candidates.find((r) => r.method === method);
    if (!match) return new Response(null, { status: 405 });

    const params = {};
    path.match(match.regex).slice(1).forEach((v, i) => { params[match.keys[i]] = decodeURIComponent(v); });

    let me = null;
    if (match.role) {
        me = currentUser(headers);
        if (!me) return unauthorized();
        if (match.role !== '*' && me.role !== match.role) return forbidden();
    }

    let body = {};
    let form = null;
    if (init.body instanceof FormData) form = init.body;
    else if (typeof init.body === 'string' && init.body) {
        try { body = JSON.parse(init.body); } catch { body = {}; }
    }

    return match.handler({ me, params, query: url.searchParams, body, form });
}

export function installMockApi() {
    const realFetch = window.fetch.bind(window);
    window.fetch = async (input, init = {}) => {
        const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!API_BASE || !raw.startsWith(API_BASE)) return realFetch(input, init);

        const url = new URL(raw);
        // A short delay so loading states behave the way they do against the real API.
        await new Promise((resolve) => setTimeout(resolve, 120));
        try {
            return await handle(url, init);
        } catch (err) {
            console.error('[demo api]', err);
            return message('Something went wrong in demo mode.', 500);
        }
    };
}

export { DEMO_PASSWORD };
