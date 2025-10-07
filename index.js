import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

// --- 1. Grund-Setup der Anwendung ---
const app = express();
const port = 3979;

// --- 2. Hilfsfunktionen ---
const getDayName = (date) => {
    return date.toLocaleString('de-DE', { weekday: 'long' });
};

const formatDateForTitle = (date) => {
    return date.toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
};


// ----------------------------------------------------------------------------------
// Route zur Anzeige des Stundenplans in HTML (/view)
// ----------------------------------------------------------------------------------
app.get('/view', async (req, res) => {
    try {
        const { server, school, username, password } = req.query;

        if (!server || !school || !username || !password) {
            return res.status(400).send('Bitte gib Server, Schule, Benutzername und Passwort als URL-Parameter an.');
        }

        const untis = new WebUntis(school, username, password, server);
        await untis.login();
        console.log('Login erfolgreich.');

        const subjectIds = [13190, 13185, 14079, 21950, 13684];

        const weekOffset = parseInt(req.query.weekOffset || '0', 10);
        const today = new Date();
        today.setDate(today.getDate() + (weekOffset * 7));
        
        const dayOfWeek = today.getDay();
        const offsetToMonday = (dayOfWeek === 0) ? -6 : 1 - dayOfWeek;
        
        const monday = new Date(today);
        monday.setDate(today.getDate() + offsetToMonday);
        
        const saturday = new Date(monday);
        saturday.setDate(monday.getDate() + 5);
        
        console.log(`Rufe Stundenpläne für den Zeitraum ${monday.toISOString().split('T')[0]} bis ${saturday.toISOString().split('T')[0]} ab...`);

        const promises = subjectIds.map(id => untis.getTimetableForRange(monday, saturday, id, 3));
        const results = await Promise.allSettled(promises);
        
        const schedule = {
            Montag: [], Dienstag: [], Mittwoch: [], Donnerstag: [], Freitag: [], Samstag: []
        };

        results.forEach(result => {
            if (result.status === 'fulfilled' && result.value?.days) {
                const timetableData = result.value;
                timetableData.days.forEach(day => {
                    const dayDate = new Date(day.date);
                    const dayName = getDayName(dayDate);

                    if (schedule[dayName] && day.gridEntries) {
                        day.gridEntries.forEach(lesson => {
                            const start = new Date(lesson.duration.start);
                            const end = new Date(lesson.duration.end);

                            const subject = lesson.position1?.[0]?.current?.longName ?? 'Unbekanntes Fach';
                            const room = lesson.position2?.[0]?.current?.shortName ?? 'N/A';
                            const teacher = lesson.position3?.[0]?.current?.longName ?? 'N/A';

                            schedule[dayName].push({
                                start: start.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
                                end: end.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }),
                                subject: subject,
                                teacher: teacher,
                                room: room,
                            });
                        });
                    }
                });
            } else if (result.status === 'rejected') {
                console.warn(`Ein Stundenplan konnte nicht geladen werden:`, result.reason.message);
            }
        });

        for (const day in schedule) {
            schedule[day].sort((a, b) => a.start.localeCompare(b.start));
        }
        
        const baseParams = new URLSearchParams(req.query);
        baseParams.set('weekOffset', (weekOffset - 1).toString());
        const prevLink = `/view?${baseParams.toString()}`;
        baseParams.set('weekOffset', '0');
        const currentLink = `/view?${baseParams.toString()}`;
        baseParams.set('weekOffset', (weekOffset + 1).toString());
        const nextLink = `/view?${baseParams.toString()}`;

        let html = `
            <!DOCTYPE html><html lang="de"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Stundenplan</title>
            <style>
                body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background-color: #f4f4f9; color: #333; margin: 0; padding: 15px; }
                h1 { text-align: center; color: #4a4a4a; margin-bottom: 5px; } 
                .date-range { text-align: center; color: #666; font-size: 1.2em; margin-top: 0; margin-bottom: 20px; }
                .navigation { display: flex; justify-content: center; gap: 10px; margin-bottom: 25px; flex-wrap: wrap; }
                .nav-button { display: inline-block; padding: 8px 16px; background-color: #007bff; color: white; text-decoration: none; border-radius: 5px; font-weight: bold; box-shadow: 0 2px 4px rgba(0,0,0,0.1); transition: background-color 0.2s; }
                .nav-button:hover { background-color: #0056b3; }
                .timetable { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
                .day-column { flex: 1 1 220px; min-width: 220px; background-color: #fff; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); padding: 10px; }
                .day-column h2 { font-size: 1.2em; text-align: center; color: #0056b3; border-bottom: 2px solid #e0e0e0; padding-bottom: 8px; margin-top: 0; margin-bottom: 12px; }
                .lesson { border: 1px solid #ddd; border-left: 5px solid #007bff; border-radius: 5px; padding: 8px; margin-bottom: 8px; background-color: #f9f9f9; font-size: 0.95em; }
                .lesson strong { font-size: 1.05em; color: #333; } 
                .lesson em { color: #0056b3; font-style: normal; font-weight: bold; }
                .lesson span { color: #555; display: block; font-size: 0.9em; margin-top: 4px; }
            </style></head><body>
            <h1>Stundenplan</h1>
            <p class="date-range">Woche vom ${formatDateForTitle(monday)} bis ${formatDateForTitle(saturday)}</p>
            <div class="navigation">
                <a href="${prevLink}" class="nav-button">⬅️ Letzte Woche</a>
                <a href="${currentLink}" class="nav-button">Aktuelle Woche</a>
                <a href="${nextLink}" class="nav-button">Nächste Woche ➡️</a>
            </div>
            <div class="timetable">
        `;

        for (const day of Object.keys(schedule)) {
            html += `<div class="day-column"><h2>${day}</h2>`;
            if (schedule[day].length > 0) {
                schedule[day].forEach(lesson => {
                    html += `<div class="lesson"><strong>🕒 ${lesson.start} - ${lesson.end}</strong><br><em>${lesson.subject}</em><span>🚪 Raum: ${lesson.room}</span><span>👤 Dozent: ${lesson.teacher}</span></div>`;
                });
            } else {
                html += `<p>Kein Unterricht</p>`;
            }
            html += `</div>`;
        }
        html += `</div></body></html>`;
        res.send(html);

    } catch (error) {
        console.error('Ein unerwarteter Fehler ist aufgetreten:', error);
        res.status(500).send('Ein schwerwiegender Fehler ist aufgetreten.');
    }
});

// ----------------------------------------------------------------------------------
// Reparierte Route für den ICS-Download (/)
// ----------------------------------------------------------------------------------
app.get('/', async (req, res) => {
    try {
        const { server, school, username, password } = req.query;
        if (!server || !school || !username || !password) {
             return res.status(400).send('Missing connection data');
        }

        const untis = new WebUntis(school, username, password, server);
        await untis.login();

        // Lade alle Kurse für einen größeren Zeitraum
        const subjectIds = [13190, 13185, 14079, 21950, 13684];
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - 2);
        const endDate = new Date();
        endDate.setMonth(endDate.getMonth() + 2);

        const promises = subjectIds.map(id => untis.getTimetableForRange(startDate, endDate, id, 3));
        const results = await Promise.allSettled(promises);
        
        const events = [];
        results.forEach(result => {
            if (result.status === 'fulfilled' && result.value?.days) {
                const timetableData = result.value;
                timetableData.days.forEach(day => {
                    if (day.gridEntries) {
                        day.gridEntries.forEach(lesson => {
                             const start = new Date(lesson.duration.start);
                             const end = new Date(lesson.duration.end);

                             events.push({
                                 start: [start.getFullYear(), start.getMonth() + 1, start.getDate(), start.getHours(), start.getMinutes()],
                                 end: [end.getFullYear(), end.getMonth() + 1, end.getDate(), end.getHours(), end.getMinutes()],
                                 title: lesson.position1?.[0]?.current?.longName ?? 'Stunde',
                                 location: lesson.position2?.[0]?.current?.shortName ?? '',
                                 description: `Lehrer: ${lesson.position3?.[0]?.current?.longName ?? ''}`,
                             });
                        });
                    }
                });
            }
        });
        
        createEvents(events, (error, value) => {
            if (error) {
                console.error(error);
                res.status(500).send('Error during calendar creation.');
                return;
            }
            res.setHeader('Content-Disposition', 'attachment; filename="timetable.ics"');
            res.setHeader('Content-Type', 'text/calendar');
            res.send(value);
        });
    } catch (error) {
        console.error('Error:', error);
        res.status(500).send('Error when retrieving the timetable.');
    }
});

// --- 3. Server starten ---
app.listen(port, () => {
    console.log(`ICSUntis Server running on http://localhost:${port}`);
    console.log(`Stundenplan-Ansicht: http://localhost:${port}/view?server=...&school=...&username=...&password=...`);
    console.log(`ICS-Download: http://localhost:${port}/?server=...&school=...&username=...&password=...`);
});
