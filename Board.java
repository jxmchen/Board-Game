import java.util.ArrayList;

/**
 * The state of the game board: the positions of the fox and the four geese.
 */
public class Board {
    /** The board is SIZE x SIZE squares. */
    public static final int SIZE = 8;

    private final GamePiece foxPiece;
    private final ArrayList<GamePiece> goosePieces;

    /**
     * Creates a new Board with the fox and geese in their standard starting
     * positions: the fox at the top, four geese along the bottom row.
     */
    public Board() {
        foxPiece = new GamePiece(this, true, new Position(0, 4));
        goosePieces = new ArrayList<GamePiece>();
        goosePieces.add(new GamePiece(this, false, new Position(7, 1)));
        goosePieces.add(new GamePiece(this, false, new Position(7, 3)));
        goosePieces.add(new GamePiece(this, false, new Position(7, 5)));
        goosePieces.add(new GamePiece(this, false, new Position(7, 7)));
    }

    /** Gets the fox piece on the Board. */
    public GamePiece getFox() {
        return foxPiece;
    }

    /** Gets the goose pieces on the Board. */
    public ArrayList<GamePiece> getGeese() {
        return goosePieces;
    }

    /**
     * Gets the game piece at a particular position.
     * @param pos The Position to check.
     * @return The GamePiece at pos, or {@code null} if the square is empty.
     */
    public GamePiece getPieceAt(Position pos) {
        if (foxPiece.getPosition().equals(pos)) {
            return foxPiece;
        }
        for (GamePiece goose : goosePieces) {
            if (goose.getPosition().equals(pos)) {
                return goose;
            }
        }
        return null;
    }

    /**
     * Determines if a position is within the bounds of the game board.
     * @param pos Position to check.
     * @return True if and only if the position is on the board.
     */
    public boolean isInBounds(Position pos) {
        return pos.getRow() >= 0 && pos.getRow() < SIZE
                && pos.getColumn() >= 0 && pos.getColumn() < SIZE;
    }
}
