import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

const app = express();
const port = 3979;

// Konstante für den 'subject'-Typ in der WebUntis API
const PERSON_TYPE_SUBJECT = 3; 

app.get('/', async (req, res) => {
    try {
        const { server, school, username, password, subjectId } = req.query;

        // Zusätzliche Überprüfung für die subjectId
        if (!server && !school && !username && !password && !subjectId) {
            return res.redirect('https://github.com/tschuerti/icsuntis');
        }

        if (!server || !school || !username || !password) {
            return res.status(400).send('Missing connection data: Please enter server, school, username and password.');
        }

        // Neue Überprüfung für die Fach-ID
        if (!subjectId) {
            // Wenn keine subjectId angegeben ist, könnte man standardmäßig den eigenen Stundenplan laden (wie zuvor)
            // oder eine Fehlermeldung senden. Hier: Fehlermeldung, um die neue Funktionalität zu erzwingen.
            return res.status(400).send('Missing parameter: Please enter a subjectId for the timetable.');
        }

        const untis = new WebUntis(school, username, password, server);
        await untis.login();

        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - 2);
        const endDate = new Date();
        endDate.setMonth(endDate.getMonth() + 2);

        // --- HIER IST DIE WESENTLICHE ÄNDERUNG ---
        // Verwende getTimetable für ein spezifisches Fach (personType: 3) und die übergebene ID
        const timetable = await untis.getTimetable(
            PERSON_TYPE_SUBJECT, 
            parseInt(subjectId), 
            startDate, 
            endDate
        );

        // Der Rest des Codes bleibt für die ICS-Erstellung gleich
        const events = timetable
            .filter(lesson => lesson.code !== 'cancelled')
            .map(lesson => {
                const dateStr = lesson.date.toString();
                const year = parseInt(dateStr.slice(0, 4));
                const month = parseInt(dateStr.slice(4, 6));
                const day = parseInt(dateStr.slice(6, 8));

                const startHour = Math.floor(lesson.startTime / 100);
                const startMinute = lesson.startTime % 100;
                const endHour = Math.floor(lesson.endTime / 100);
                const endMinute = lesson.endTime % 100;

                const subjects = lesson.su.map(subject => subject.longname).join(', ');
                const rooms = lesson.ro ? lesson.ro.map(room => room.name).join(', ') : 'No room specified';
                const teachers = lesson.te ? lesson.te.map(teacher => teacher.longname).join(', ') : 'No teacher specified';

                const inf = lesson.info ? `\n\nInfo: ${lesson.info || ''}` : '';
                const fullinfo = `Teacher: ${teachers}${inf}`;

                return {
                    start: [year, month, day, startHour, startMinute],
                    end: [year, month, day, endHour, endMinute],
                    title: subjects || 'Stunde',
                    location: rooms,
                    description: fullinfo,
                };
            });

        const mergedEvents = [];
        for (let i = 0; i < events.length; i++) {
            const currentEvent = events[i];
            const nextEvent = events[i + 1];

            if (
                nextEvent &&
                currentEvent.title === nextEvent.title &&
                currentEvent.location === nextEvent.location &&
                currentEvent.description === nextEvent.description &&
                currentEvent.start[0] === nextEvent.start[0] && // Same year
                currentEvent.start[1] === nextEvent.start[1] && // Same month
                currentEvent.start[2] === nextEvent.start[2] // Same day
            ) {
                mergedEvents.push({
                    ...currentEvent,
                    end: nextEvent.end
                });
                i++; // Skip the next event
            } else {
                mergedEvents.push(currentEvent);
            }
        }

        createEvents(mergedEvents, (error, value) => {
            if (error) {
                console.error(error);
                res.status(500).send('Error during calendar creation.');
                return;
            }

            res.setHeader('Content-Disposition', `attachment; filename="timetable_${subjectId}.ics"`);
            res.setHeader('Content-Type', 'text/calendar');
            res.send(value);
        });
    } catch (error) {
        console.error('Error when retrieving the timetable:', error);
        res.status(500).send('Error when retrieving the timetable.');
    }
});

app.listen(port, () => {
    console.log(`ICSUntis running on http://localhost:${port}`);
});
