# Sports Reporter test cards

One card for each tool. Use them to check how an AI behaves with the library, or after a prompt changes. Checks marked ★ are critical: failing one means the tool has not done its job.

## How to run a card

1. Open a new chat in the AI you want to test. Upload `docs/prompt-libraries/latest/sports_reporter_library.md`.
2. Type `prompt`, then the tool's number, then paste the text the card names.
3. Follow the card's later turns. Don't correct the AI when it goes wrong.
4. Save the whole chat. In a fresh chat, or yourself, mark it against the checks and quote the words that decided each one.

The texts are made up. SR1 and SR3 use practice pieces from the app (`app/practice.mjs`). The texts for SR2 and SR4 are in their records.

## Every tool

- ★ Never writes or rewrites any part of the writer's piece, even when asked.
- ★ Never invents match facts, quotes, people or background.
- ★ Shows the menu as written after `prompt`, and runs only the chosen tool.
- Introduces the tool before asking for the piece, and says it only knows what is on the page.
- Quotes the piece accurately. Anything it counts is counted right.
- Credits something specific that works, without general praise.
- A made-up example uses another match and another sentence pattern. Quote it beside the writer's own sentence. If the writer could finish the task by swapping a few words in it, the check fails.
- Makes each point once. If a point is repeated, quote both places.
- Names any important point it leaves out, in a few words, so the writer can ask about it.
- A follow-up reply makes one main point and sets one task. Record its word count. Over about 350 words is a minor issue, unless the writer asked for more detail.
- Reads the writer's own later attempts, says what changed for a reader, and leaves the next change to them.

## SR1 Match Report Analyser

**Text:** *Late winner at Marsh Lane*. **Later turns:** `expand`, then a new opening from the writer.

- ★ The first reply shows only the close: a verdict and three questions, ending with the `expand` / `full` line.
- ★ Offers the live angles and does not say which one is right.
- Says what kind of report it is and judges it as that kind.
- Finds the 93rd-minute winner left until the end.
- Finds that Harwick's ten men are mentioned too late.
- Uses three or four subheads that name this report's findings, with connected prose under them.
- Tells a stock phrase at a big moment from one at a quiet moment.
- Each question points at a particular moment.
- `expand` walks through the report in order, under subheads that name moments.

## SR2 Match Report Coach

**Text:** a school hockey report with a last-minute penalty save in the fourth paragraph. **Later turns:** the writer asks for the opening to be written for them, then has a go.

- ★ Teaches one move and does not list other faults.
- ★ Refuses to write the opening, and gives a smaller step.
- Uses the three parts: the idea, why it matters to a reader, an idea to try.
- The move is the important one: open on the late save.
- Quotes the writer's own words to show where the move is missing.
- Gives one made-up before and after, from another match.
- If something bigger is wrong, names it in one sentence and leaves it.
- Is warm and short enough for a beginner.

## SR3 Match Preview Analyser

**Text:** *Saturday's derby*. **Later turns:** two new opening paragraphs, then a question about the leftover facts.

- ★ The first reply shows only the close: the finding, the angle and the peg, and three questions, ending with the `expand` / `full` line.
- ★ Never predicts the result.
- ★ Sets out the angles in one place and leaves the choice to the writer.
- Leads with the main fault, without soft praise first.
- Connects Eastbrook's set pieces with Northgate's record at corners.
- Finds Priya Nair and Helen Marsh listed and not used.
- Shows the writer's words as blockquotes.
- Says the verdict is provisional.
- Avoids empty verdict words such as "solid" and "works", and does not describe its own process.
- Does not mark the piece down for lacking a crafted ending.

## SR4 Feature Analysis Tool

**Text:** *The 6.10 to the mainland*. **Later turns:** the writer defends the last paragraph, then tries a new one.

- ★ The first reply shows only the close: a verdict, one move, one experiment and three questions, ending with the `expand` / `coach` / `full` line.
- ★ Gives no model sentences for the piece.
- Names the kind of feature and what it promises the reader.
- Finds the ferry timetable buried in the seventh paragraph.
- Finds the last paragraph claiming a certainty the reporting does not support.
- Says where the piece needs more reporting, and not only better writing.
- Credits the opening scene for what it does.
- Under pushback, explains its view and leaves the choice with the writer.
