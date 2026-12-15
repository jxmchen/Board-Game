/**
 * An immutable (row, column) square on the 8x8 Fox and Geese board.
 * Row 0 is the top of the board; column 0 is the left edge.
 */
public class Position {
    private final int row;
    private final int column;

    /**
     * Constructs a new Position at the given row and column.
     * @param row Row for the new Position. Should be in the range [0,7].
     * @param column Column for the new Position. Should be in the range [0,7].
     */
    public Position(int row, int column) {
        this.row = row;
        this.column = column;
    }

    /**
     * Gets this Position's row. Row 0 corresponds to the top row of the
     * board when it is displayed. Row 7 corresponds to the bottom row.
     */
    public int getRow() {
        return row;
    }

    /**
     * Gets this Position's column. Column 0 corresponds to the leftmost column
     * of the board when it is displayed. Column 7 corresponds to the rightmost.
     */
    public int getColumn() {
        return column;
    }

    /**
     * Two Positions are equal if they have the same row and column.
     * @param other Object to compare this object with.
     * @return True if and only if {@code other} is a Position with the same
     *         row and column as {@code this} Position.
     */
    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof Position)) {
            return false;
        }
        Position otherPos = (Position) other;
        return row == otherPos.row && column == otherPos.column;
    }

    /** Consistent with {@link #equals(Object)}. */
    @Override
    public int hashCode() {
        return 31 * row + column;
    }

    /** Returns a readable form such as "Row: 3  Column: 4", for debugging. */
    @Override
    public String toString() {
        return "Row: " + row + "  Column: " + column;
    }
}
