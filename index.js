import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

// --- 1. Grund-Setup der Anwendung ---
const app = express();
const port = 3979;

// --- 2. Hilfsfunktionen ---
const formatTime = (time) => {
    const timeStr = time.toString().padStart(4, '0');
    return `${timeStr.slice(0, 2)}:${timeStr.slice(2, 4)}`;
};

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
        
        const allLessons = [];
        results.forEach(result => {
            if (result.status === 'fulfilled' && result.value.length > 0) {
                allLessons.push(...result.value);
            } else if (result.status === 'rejected') {
                console.warn(`Ein Stundenplan konnte nicht geladen werden (vermutlich keine Stunden in dieser Woche):`, result.reason.message);
            }
        });
        
        allLessons.sort((a, b) => a.startTime - b.startTime);
        console.log(`Insgesamt ${allLessons.length} Stunden in dieser Woche gefunden und verarbeitet.`);
        
        // --- DEBUG-BLOCK ZUM ANALYSIEREN DER DATEN ---
        if (allLessons.length > 0) {
            console.log("--- DEBUG-INFO: Rohdaten der ersten gefundenen Stunde ---");
            // JSON.stringify sorgt für eine schön formatierte, gut lesbare Ausgabe
            console.log(JSON.stringify(allLessons[0], null, 2));
            console.log("----------------------------------------------------------");
        }
        
        const schedule = {
            Montag: [], Dienstag: [], Mittwoch: [], Donnerstag: [], Freitag: [], Samstag: []
        };
        
        for (const lesson of allLessons) {
            if (lesson.code === 'cancelled') continue;
            const lessonDate = WebUntis.convertUntisDate(lesson.date.toString());
            const dayName = getDayName(lessonDate);
            if (schedule[dayName]) {
                schedule[dayName].push({
                    start: formatTime(lesson.startTime),
                    end: formatTime(lesson.endTime),
                    subject: lesson.su?.map(s => s.longname).join(', ') ?? 'Unbekanntes Fach',
                    teacher: lesson.te?.map(t => t.name).join(', ') ?? 'N/A',
                    room:    lesson.ro?.map(r => r.name).join(', ') ?? 'N/A',
                });
            }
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
// Original-Route für den ICS-Download (/)
// ----------------------------------------------------------------------------------
app.get('/', async (req, res) => {
    try {
        const { server, school, username, password, subjectId } = req.query;
        if (!server && !school && !username && !password) { return res.redirect('https://github.com/tschuerti/icsuntis'); }
        if (!server || !school || !username || !password) { return res.status(400).send('Missing connection data');}
        const untis = new WebUntis(school, username, password, server);
        await untis.login();
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - 2);
        const endDate = new Date();
        endDate.setMonth(endDate.getMonth() + 2);
        let timetable;
        if (subjectId) {
            timetable = await untis.getTimetableForRange(startDate, endDate, parseInt(subjectId, 10), 3);
        } else {
            timetable = await untis.getOwnTimetableForRange(startDate, endDate);
        }
        const events = timetable
            .filter(lesson => lesson.code !== 'cancelled')
            .map(lesson => {
                const dateStr = lesson.date.toString();
                const year = parseInt(dateStr.slice(0, 4)); const month = parseInt(dateStr.slice(4, 6)); const day = parseInt(dateStr.slice(6, 8));
                const startHour = Math.floor(lesson.startTime / 100); const startMinute = lesson.startTime % 100;
                const endHour = Math.floor(lesson.endTime / 100); const endMinute = lesson.endTime % 100;
                return {
                    start: [year, month, day, startHour, startMinute],
                    end: [year, month, day, endHour, endMinute],
                    title: lesson.su?.map(s => s.longname).join(', ') ?? 'Stunde',
                    location: lesson.ro?.map(r => r.name).join(', ') ?? '',
                    description: `Lehrer: ${lesson.te?.map(t => t.name).join(', ') ?? ''}`,
                };
            });
        createEvents(events, (error, value) => {
            if (error) { res.status(500).send('Error during calendar creation.'); return; }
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
});
