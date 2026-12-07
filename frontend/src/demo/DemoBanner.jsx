import React, { useState } from 'react';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from './seed';
import { resetDemoData } from './mockApi';

// Shown on every page in demo mode: makes clear the data is sample data and gives the sign-in
// details for each role, since there is no real sign-up email to receive.
export default function DemoBanner() {
    const [open, setOpen] = useState(false);

    const reset = () => {
        resetDemoData();
        window.location.href = '/';
    };

    return (
        <div className="bg-amber-400 text-slate-900 text-sm">
            <div className="max-w-7xl mx-auto px-4 py-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                <span className="font-semibold">
                    Demo mode: sample data stored only in your browser. No real backend.
                </span>
                <button type="button" onClick={() => setOpen((v) => !v)} className="underline font-semibold">
                    {open ? 'Hide demo logins' : 'Show demo logins'}
                </button>
                <button type="button" onClick={reset} className="underline">
                    Reset demo data
                </button>
            </div>
            {open && (
                <div className="max-w-7xl mx-auto px-4 pb-3 flex flex-wrap justify-center gap-3">
                    {DEMO_ACCOUNTS.map((a) => (
                        <div key={a.role} className="bg-white/70 rounded-lg px-3 py-1.5">
                            <span className="font-bold">{a.role}:</span> {a.email}
                        </div>
                    ))}
                    <div className="bg-white/70 rounded-lg px-3 py-1.5">
                        <span className="font-bold">Password:</span> {DEMO_PASSWORD}
                    </div>
                    <div className="bg-white/70 rounded-lg px-3 py-1.5">
                        <span className="font-bold">Sign-up code:</span> any 5 digits
                    </div>
                </div>
            )}
        </div>
    );
}
