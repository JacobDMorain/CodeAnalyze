int helper(int value) {
    return value + 1;
}

int overloaded(int value) {
    return value;
}

double overloaded(double value) {
    return value;
}

int entry(int input) {
    int current = helper(input);
    if (current > 10) {
        current = overloaded(current);
    }
    return current;
}
