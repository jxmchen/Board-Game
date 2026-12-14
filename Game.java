/**
 * Runs one game of Fox and Geese: tracks whose turn it is, handles clicks
 * from the {@link GameWindow}, and lets an optional AI play the geese.
 * <p>The geese move first. The fox wins by reaching the bottom row (or if the
 * geese can no longer move); the geese win by trapping the fox.</p>
 */
public class Game implements GameWindow.GameInterface {
    private final Ai gooseAi;
    private final Board board;
    private final GameWindow gw;
    private GamePiece selectedPiece = null;
    /** Moves made so far. Even: geese to move. Odd: fox to move. */
    private int turn = 0;

    /**
     * Constructs a two-player game: a human moves the geese on the geese's
     * turn and the fox on the fox's turn. Shows the window and gives the
     * geese the first move.
     */
    public Game() {
        this(null);
    }

    /**
     * Constructs a game where the geese are played by an AI and a human plays
     * the fox. The AI makes the geese's first move before this constructor
     * returns, so the user first sees the board on the fox's turn.
     *
     * @param gooseAi The AI for the geese, or null for a two-player game.
     */
    public Game(Ai gooseAi) {
        this.gooseAi = gooseAi;
        this.board = new Board();
        this.gw = new GameWindow();
        gw.show();
        playAiTurnIfNeeded();
        gw.gameUpdated(this);
    }

    /** Gets the Board containing all the pieces in this Game. */
    public Board getBoard() {
        return board;
    }

    /** @return The currently selected GamePiece, or {@code null} if none. */
    public GamePiece getSelectedPiece() {
        return selectedPiece;
    }

    /** @return True if and only if the fox is trapped (has no legal moves). */
    public boolean hasFoxLost() {
        return board.getFox().getLegalMoves().isEmpty();
    }

    /**
     * @return True if and only if the fox has reached the bottom row, or
     *         none of the geese can move.
     */
    public boolean haveGeeseLost() {
        if (board.getFox().getPosition().getRow() == Board.SIZE - 1) {
            return true;
        }
        for (GamePiece goose : board.getGeese()) {
            if (!goose.getLegalMoves().isEmpty()) {
                return false;
            }
        }
        return true;
    }

    /** @return True if it is the fox's turn, false if it is the geese's. */
    public boolean isFoxTurn() {
        return turn % 2 == 1;
    }

    /**
     * Handles a click on the board (called by the GameWindow).
     * <ul>
     * <li>Clicking a piece whose side is to move selects it.</li>
     * <li>Clicking a legal destination for the selected piece moves it and
     *     ends the turn.</li>
     * <li>Any other click clears the selection without using up the turn.</li>
     * </ul>
     *
     * @param clicked Position that was clicked.
     */
    public void handleBoardClick(Position clicked) {
        GamePiece clickedPiece = board.getPieceAt(clicked);
        if (clickedPiece != null) {
            boolean piecesTurn = clickedPiece.isFox() == isFoxTurn();
            selectedPiece = piecesTurn ? clickedPiece : null;
        } else {
            if (selectedPiece != null && selectedPiece.moveTo(clicked)) {
                turn++;
            }
            selectedPiece = null;
        }
        gw.gameUpdated(this);

        if (playAiTurnIfNeeded()) {
            gw.gameUpdated(this);
        }
    }

    /**
     * If an AI controls the geese, it is the geese's turn and the game is not
     * over, lets the AI make its move.
     * @return True if the AI moved.
     */
    private boolean playAiTurnIfNeeded() {
        if (gooseAi == null || isFoxTurn() || isGameOver()) {
            return false;
        }
        gooseAi.makeNextMove(board);
        turn++;
        selectedPiece = null;
        return true;
    }

    private boolean isGameOver() {
        return hasFoxLost() || haveGeeseLost();
    }
}
