# Fox and Geese

A Java Swing version of **Fox and Geese**, a two-sided strategy game played on the dark squares of an 8×8 board. You can play it two-player, or as the fox against a computer that controls the geese.

## Rules

- **Setup:** the fox starts at the top of the board, and four geese start along the bottom row.
- **Moving:** the geese move first. Each turn, one piece moves one square diagonally onto an empty square.
  - The **fox** can move diagonally in any direction.
  - A **goose** can only move diagonally upward.
- **Winning:**
  - The **fox wins** by reaching the bottom row, or if the geese can no longer move.
  - The **geese win** by trapping the fox so it has no legal move.

## How to run

You need a Java JDK (8 or newer).

```bash
javac *.java
java FoxAndGeeseAi   # you play the fox against a goose AI
java FoxAndGeese     # two players on one computer
```

Click a piece to select it, then click a highlighted square to move it.

### Goose AIs

To pick the opponent, edit `FoxAndGeeseAi.java`:

| AI | Strength |
|---|---|
| `CrazyGoodGooseAi` | Plays near-perfectly and wins every time |
| `ProgressiveGooseAi` | Sensible but not clever |
| `RandomGooseAi` | Makes random legal moves |

## Project structure

| File | Purpose |
|---|---|
| `Position.java` | An immutable (row, column) square |
| `GamePiece.java` | A fox or goose, and its legal moves |
| `Board.java` | Piece positions and board bounds |
| `Game.java` | Turn order, click handling, win/lose rules, AI turns |
| `GameWindow.java` | Swing user interface |
| `Ai.java`, `*GooseAi.java` | Computer players for the geese |
| `FoxAndGeese.java`, `FoxAndGeeseAi.java` | Entry points |

## Background

This started as a pair-programming school project in an introductory Java course in 2013.

- **Course staff provided:** the user interface (`GameWindow`), the AI framework and goose AIs, and the two launcher classes.
- **Students implemented:** the game model and rules (`Position`, `GamePiece`, `Board`, `Game`).

In 2026 the student code was cleaned up and several bugs were fixed:
- Pieces could move off the top and left edges of the board.
- An illegal click used up the player's turn.
- The turn counter was shared between games.
- Starting a game without an AI crashed it.
