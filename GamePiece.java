import java.util.ArrayList;

/**
 * One game piece: either the fox or a goose.
 * <p>The fox moves one square diagonally in any direction. A goose moves one
 * square diagonally upward only (toward row 0). Neither piece can move onto
 * an occupied square or off the board.</p>
 */
public class GamePiece {
    private final Board board;
    private final boolean isFox;
    private Position position;

    /**
     * Constructs a new GamePiece.
     * @param board The Board instance that contains this GamePiece.
     * @param isFox Whether this GamePiece represents a fox.
     * @param position The starting position for this GamePiece.
     */
    public GamePiece(Board board, boolean isFox, Position position) {
        this.board = board;
        this.isFox = isFox;
        this.position = position;
    }

    /** @return True if this piece is the fox, false if it is a goose. */
    public boolean isFox() {
        return isFox;
    }

    /** @return The piece's current Position. */
    public Position getPosition() {
        return position;
    }

    /**
     * Computes all the legal moves for this piece: diagonal steps that stay
     * on the board and land on an empty square (any direction for the fox,
     * upward only for a goose).
     *
     * @return The Positions this piece may legally move to.
     */
    public ArrayList<Position> getLegalMoves() {
        int row = position.getRow();
        int column = position.getColumn();

        ArrayList<Position> candidates = new ArrayList<Position>();
        candidates.add(new Position(row - 1, column - 1));
        candidates.add(new Position(row - 1, column + 1));
        if (isFox) {
            candidates.add(new Position(row + 1, column - 1));
            candidates.add(new Position(row + 1, column + 1));
        }

        ArrayList<Position> legalMoves = new ArrayList<Position>();
        for (Position candidate : candidates) {
            if (board.isInBounds(candidate) && board.getPieceAt(candidate) == null) {
                legalMoves.add(candidate);
            }
        }
        return legalMoves;
    }

    /**
     * Moves this piece, if the move is legal.
     * @param newPosition Where to move. If this is not a legal move for the
     *        piece, nothing happens.
     * @return True if the piece was moved, false if the move was illegal.
     */
    public boolean moveTo(Position newPosition) {
        if (getLegalMoves().contains(newPosition)) {
            position = newPosition;
            return true;
        }
        return false;
    }
}
