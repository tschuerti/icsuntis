import express from 'express';
import { createEvents } from 'ics';
import { WebUntis } from 'webuntis';

const app = express();
const port = 3979;
const PERSON_TYPE_SUBJECT = 3; 

app.get('/', async (req, res) => {
    try {
        // Hinzufügen von 'debug' zur Abfrage
        const { server, school, username, password, subjectId, debug } = req.query;

        if (!server || !school || !username || !password || !subjectId) {
            return res.status(400).send('Missing connection data (server, school, username, password) or missing subjectId.');
        }

        const untis = new WebUntis(school, username, password, server);
        await untis.login();

        // Datumserstellung (als ECHTE Date-Objekte)
        const startDate = new Date();
        startDate.setMonth(startDate.getMonth() - 2);
        const endDate = new Date();
        endDate.setMonth(endDate.getMonth() + 2);
        
        // ************************************************************
        // KORREKTUR: Umstellung auf untis.getTimetableForRange()
        //            Diese Methode erwartet ECHTE Date-Objekte an dritter 
        //            und vierter Stelle.
        // ************************************************************
        
        const timetable = await untis.getTimetableForRange(
            parseInt(subjectId),       // 1. Argument: Die ID (number)
            PERSON_TYPE_SUBJECT,       // 2. Argument: Der Typ (number: 3 für Subject)
            startDate,                 // 3. Argument: Startdatum (Date-Objekt)
            endDate                    // 4. Argument: Enddatum (Date-Objekt)
        );

        // Debug-Funktionalität
        if (debug === 'true') {
            res.setHeader('Content-Disposition', `attachment; filename="timetable_subject_${subjectId}_raw.json"`);
            res.setHeader('Content-Type', 'application/json');
            return res.send(JSON.stringify(timetable, null, 2));
        }

        // Rest des Codes (unverändert) zur ICS-Erstellung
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

            res.setHeader('Content-Disposition', `attachment; filename="timetable_subject_${subjectId}.ics"`);
            res.setHeader('Content-Type', 'text/calendar');
            res.send(value);
        });
    } catch (error) {
        console.error('Error when retrieving the timetable:', error);
        res.status(500).send(`Error when retrieving the timetable: ${error.message}.`);
    }
});

app.listen(port, () => {
    console.log(`ICSUntis running on http://localhost:${port}`);
});
